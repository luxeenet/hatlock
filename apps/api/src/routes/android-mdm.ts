// Android Enterprise Management & Device Owner Provisioning Route
// HatLock by Luxeenet — Official Android Enterprise Capabilities

import * as crypto from 'crypto';
import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { env } from '../lib/env.js';
import { DeviceOS, DeviceStatus, CommandStatus, ProtectionLevel, AuditAction } from '@prisma/client';
import { logger } from '../lib/logger.js';
import { auditLog } from '../services/audit.js';
import { acknowledgeCommand } from '../services/device-commands.js';
import { buildSignedAndroidPolicy, extractSpkiBase64 } from '../services/android-policy.js';
import { getOrCreateOfflineUnlockCredential, issueOfflineUnlockCode } from '../services/offline-unlock.js';
import { extractDeviceToken, hashDeviceToken, requireDeviceAuth, safeHashEquals, verifyDeviceToken } from '../middleware/device-auth.js';
import { requirePermission } from '../middleware/permissions.js';
import QRCode from 'qrcode';

const AndroidEnrollSchema = z.object({
  deviceId: z.string().uuid(),
  serialNumber: z.string().min(1),
  imei1: z.string().optional(),
  imei2: z.string().optional(),
  androidId: z.string().optional(),
  manufacturer: z.string().min(1),
  model: z.string().min(1),
  osVersion: z.string().default('14.0'),
  agentVersion: z.string().default('2.0.0'),
  hardwareKeystoreSupported: z.boolean().default(true),
  devicePublicKey: z.string().optional(),
  screenLockActive: z.boolean().default(false),
  playIntegrityVerdict: z.string().optional(), // MEETS_STRONG_INTEGRITY, MEETS_DEVICE_INTEGRITY
  provisioningToken: z.string().optional(),
  clientType: z.enum(['ANDROID_DPC', 'WEB_PORTAL']).default('WEB_PORTAL'),
  isDeviceOwner: z.boolean().optional(),
  securityPatchLevel: z.string().optional()
});

const AndroidHeartbeatSchema = z.object({
  deviceId: z.string().uuid(),
  batteryLevel: z.number().min(0).max(100).optional(),
  storageAvailableBytes: z.number().optional(),
  screenLockEnabled: z.boolean().default(true),
  tamperDetected: z.boolean().default(false),
  tamperReason: z.string().optional(),
  isRestricted: z.boolean().optional(),
  agentVersion: z.string().optional(),
  osVersion: z.string().optional(),
  isDeviceOwner: z.boolean().optional(),
  simOperator: z.string().optional(),
  rootDetected: z.boolean().optional(),
  adbEnabled: z.boolean().optional(),
  clockTampered: z.boolean().optional(),
  offlineLockActive: z.boolean().optional(),
  lastOfflineCounter: z.number().int().min(0).max(99).optional(),
  offlineOverrideActive: z.boolean().optional()
});

const AndroidAckSchema = z.object({
  commandId: z.string().uuid(),
  deviceId: z.string().uuid(),
  success: z.boolean(),
  failReason: z.string().optional()
});

const OfflineUnlockCodeSchema = z.object({
  duration: z.enum(['24H', '3D', '7D', '30D', 'PERMANENT']).default('24H')
});

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function computeProvisioningToken(deviceId: string): string {
  return crypto
    .createHmac('sha256', env.ENCRYPTION_KEY)
    .update(`android-provision:${deviceId}`, 'utf8')
    .digest('hex')
    .slice(0, 32);
}

async function hasActiveDeviceToken(deviceId: string): Promise<boolean> {
  const count = await prisma.deviceCredential.count({
    where: {
      deviceId,
      credentialType: 'DEVICE_TOKEN',
      revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }]
    }
  });
  return count > 0;
}

async function issueFreshDeviceToken(deviceId: string): Promise<string> {
  const tokenBytes = crypto.randomBytes(48).toString('base64url');
  const tokenHash = hashDeviceToken(tokenBytes);
  await prisma.deviceCredential.create({
    data: {
      deviceId,
      credentialType: 'DEVICE_TOKEN',
      credentialHash: tokenHash
    }
  });
  return tokenBytes;
}

// Real SHA-256 signing certificate digest for apps/api/public/downloads/android/HatLockEnterpriseAgent.apk
// Computed via apksigner verify --print-certs (matches build-apk.ps1 output)
const ANDROID_APK_SIGNATURE_SHA256_HEX =
  process.env.ANDROID_APK_SIGNATURE_SHA256_HEX ||
  '6c86f20d11027a0bf285ea7c046b8800e56578a09fef8305838b4dcce63c23d1';

export function getAndroidApkSignatureChecksum(): string {
  return Buffer.from(ANDROID_APK_SIGNATURE_SHA256_HEX, 'hex').toString('base64url');
}

function getBaseUrl(request: FastifyRequest): string {
  const forwardedHost = request.headers['x-forwarded-host'];
  const host = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) || request.headers.host;
  const forwardedProto = request.headers['x-forwarded-proto'];
  const proto = (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto) || (request.protocol === 'https' ? 'https' : 'http');

  if (host && !host.startsWith('localhost') && !host.startsWith('127.0.0.1')) {
    return `${proto}://${host}`;
  }
  return env.API_BASE_URL || 'https://ido.luxeenet.com';
}

export async function androidMdmRoutes(server: FastifyInstance) {
  // --------------------------------------------------------------------------
  // 1. Android Device Owner Provisioning Payload (QR Code Configuration)
  // --------------------------------------------------------------------------
  server.get('/provisioning-profile/:deviceId', {
    schema: {
      tags: ['Android Enterprise'],
      summary: 'Generate Android Device Owner QR code provisioning profile'
    }
  }, async (request: FastifyRequest<{ Params: { deviceId: string } }>, reply: FastifyReply) => {
    const { deviceId } = request.params;
    const baseUrl = getBaseUrl(request);

    const device = await prisma.device.findUnique({
      where: { id: deviceId },
      include: {
        business: { select: { id: true, name: true, phone: true } },
        financingAgreements: {
          where: { status: { in: ['ACTIVE', 'PAYMENT_DUE', 'GRACE_PERIOD', 'RESTRICTED'] } },
          select: { agreementNumber: true, financedBalanceTZS: true }
        },
        rentalAgreements: {
          where: { status: { in: ['ACTIVE', 'PAYMENT_DUE', 'GRACE_PERIOD', 'RESTRICTED'] } },
          select: { agreementNumber: true }
        }
      }
    });

    if (!device) {
      return reply.status(404).send({ error: 'DEVICE_NOT_FOUND' });
    }

    const agreementNumber =
      device.financingAgreements[0]?.agreementNumber ||
      device.rentalAgreements[0]?.agreementNumber ||
      'IDO-FINANCED';

    // RFC-compliant URL-safe Base64 SHA-256 signature checksum (without padding '=')
    const checksumBase64Url = getAndroidApkSignatureChecksum();

    // Standard Android Enterprise Device Owner Provisioning Bundle
    const provisioningPayload = {
      'android.app.extra.PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME': 'com.luxeenet.hatlock.mdm/.HatLockDeviceAdminReceiver',
      'android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_NAME': 'com.luxeenet.hatlock.mdm',
      'android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_DOWNLOAD_LOCATION': `${baseUrl}/downloads/android/HatLockEnterpriseAgent.apk`,
      'android.app.extra.PROVISIONING_DEVICE_ADMIN_SIGNATURE_CHECKSUM': checksumBase64Url,
      'android.app.extra.PROVISIONING_LEAVE_ALL_SYSTEM_APPS_ENABLED': true,
      'android.app.extra.PROVISIONING_SKIP_ENCRYPTION': false,
      'android.app.extra.PROVISIONING_ADMIN_EXTRAS_BUNDLE': {
        apiUrl: baseUrl,
        deviceId: device.id,
        serialNumber: device.serialNumber,
        businessId: device.businessId,
        businessName: device.business?.name || 'ido Financed Device',
        businessContact: device.business?.phone || '+255700000000',
        agreementNumber,
        provisioningToken: computeProvisioningToken(device.id),
        signingPublicKey: extractSpkiBase64(env.COMMAND_SIGNING_PUBLIC_KEY),
        enforceFactoryResetProtection: true,
        enforceKioskRestrictionsOnLock: true,
        heartbeatIntervalSeconds: 30
      }
    };

    // Standard camera scannable URL (opens mobile web onboarding on any phone)
    const cameraEnrollUrl = `${baseUrl}/api/v1/mdm/android/enroll-view/${device.id}`;

    // Generate base64 Data URLs for both QR codes
    const qrString = JSON.stringify(provisioningPayload);
    const qrDataUrl = await QRCode.toDataURL(qrString, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 480,
      color: { dark: '#000000', light: '#ffffff' }
    });

    const cameraQrDataUrl = await QRCode.toDataURL(cameraEnrollUrl, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 480,
      color: { dark: '#000000', light: '#ffffff' }
    });

    return reply.send({
      deviceId: device.id,
      format: 'ANDROID_ENTERPRISE_QR',
      qrJson: provisioningPayload,
      qrDataUrl,
      qrImageUrl: `/api/v1/mdm/android/provisioning-qr/${device.id}`,
      cameraEnrollUrl,
      cameraQrDataUrl,
      cameraQrImageUrl: `/api/v1/mdm/android/camera-qr/${device.id}`,
      packageDownloadUrl: `${baseUrl}/downloads/android/HatLockEnterpriseAgent.apk`
    });
  });

  // Direct PNG stream of Standard Camera Scannable QR Code (opens mobile onboarding)
  server.get('/camera-qr/:deviceId', {
    schema: {
      tags: ['Android Enterprise'],
      summary: 'Direct PNG stream of standard camera-scannable onboarding QR code'
    }
  }, async (request: FastifyRequest<{ Params: { deviceId: string } }>, reply: FastifyReply) => {
    const { deviceId } = request.params;
    const baseUrl = getBaseUrl(request);
    const cameraEnrollUrl = `${baseUrl}/api/v1/mdm/android/enroll-view/${deviceId}`;

    const buffer = await QRCode.toBuffer(cameraEnrollUrl, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 512,
      color: { dark: '#000000', light: '#ffffff' }
    });

    reply.header('Content-Type', 'image/png');
    reply.header('Cache-Control', 'public, max-age=300');
    return reply.send(buffer);
  });

  // Mobile Web Enrollment Page for Camera Scan
  server.get('/enroll-view/:deviceId', {
    schema: {
      tags: ['Android Enterprise'],
      summary: 'Mobile-friendly device onboarding webpage opened by camera scan'
    }
  }, async (request: FastifyRequest<{ Params: { deviceId: string } }>, reply: FastifyReply) => {
    const { deviceId } = request.params;
    const baseUrl = getBaseUrl(request);

    const device = await prisma.device.findUnique({
      where: { id: deviceId },
      include: {
        business: { select: { name: true, phone: true } },
        financingAgreements: {
          where: { status: { in: ['ACTIVE', 'PAYMENT_DUE', 'GRACE_PERIOD', 'RESTRICTED'] } },
          select: { agreementNumber: true }
        },
        rentalAgreements: {
          where: { status: { in: ['ACTIVE', 'PAYMENT_DUE', 'GRACE_PERIOD', 'RESTRICTED'] } },
          select: { agreementNumber: true }
        }
      }
    });

    if (!device) {
      reply.header('Content-Type', 'text/html; charset=utf-8');
      return reply.status(404).send(`<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Device Not Found - ido</title>
<style>body{background:#0b0f19;color:#e2e8f0;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;padding:30px;text-align:center;}
.box{background:#121927;border:1px solid #1e293b;border-radius:16px;padding:30px;max-width:400px;margin:50px auto;}
h2{color:#f87171;margin-bottom:8px;}</style>
</head><body><div class="box"><h2>Device Not Found</h2><p>This device registration could not be located in ido.</p></div></body></html>`);
    }

    const agreementNumber =
      device.financingAgreements[0]?.agreementNumber ||
      device.rentalAgreements[0]?.agreementNumber ||
      'IDO-SECURED';

    const isAlreadyActive = device.status === 'ACTIVE' || device.complianceStatus === 'COMPLIANT';

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>ido — Mobile Device Onboarding</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: #0b0f19;
      color: #e2e8f0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      padding: 16px;
      line-height: 1.5;
    }
    .container {
      max-width: 480px;
      margin: 0 auto;
      padding-bottom: 30px;
    }
    .header {
      text-align: center;
      padding: 24px 0 16px;
    }
    .logo-badge {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: rgba(16, 185, 129, 0.1);
      border: 1px solid rgba(16, 185, 129, 0.3);
      color: #34d399;
      padding: 6px 14px;
      border-radius: 9999px;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.5px;
    }
    .card {
      background: #121927;
      border: 1px solid #1e293b;
      border-radius: 18px;
      padding: 20px;
      margin-bottom: 16px;
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.5);
    }
    .device-title {
      font-size: 18px;
      font-weight: 700;
      color: #ffffff;
      margin-bottom: 4px;
    }
    .device-serial {
      font-family: monospace;
      font-size: 13px;
      color: #38bdf8;
      margin-bottom: 14px;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 9999px;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .pill-active { background: rgba(16, 185, 129, 0.15); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.3); }
    .pill-pending { background: rgba(245, 158, 11, 0.15); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.3); }
    .btn {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      width: 100%;
      padding: 14px 18px;
      border-radius: 14px;
      font-size: 14px;
      font-weight: 700;
      text-decoration: none;
      cursor: pointer;
      transition: all 0.2s ease;
      border: none;
      margin-bottom: 10px;
    }
    .btn:last-child { margin-bottom: 0; }
    .btn-primary {
      background: #10b981;
      color: #06281e;
    }
    .btn-primary:hover { background: #059669; }
    .btn-primary:active { transform: scale(0.98); }
    .btn-secondary {
      background: #1e293b;
      color: #e2e8f0;
      border: 1px solid #334155;
    }
    .btn-secondary:hover { background: #334155; }
    .btn-outline {
      background: transparent;
      color: #818cf8;
      border: 1px solid rgba(129, 140, 248, 0.4);
    }
    .info-row {
      display: flex;
      justify-content: space-between;
      padding: 8px 0;
      border-bottom: 1px solid #1e293b;
      font-size: 12px;
    }
    .info-row:last-child { border-bottom: none; }
    .info-label { color: #94a3b8; }
    .info-value { color: #f1f5f9; font-weight: 600; text-align: right; }
    .steps {
      background: #0b0f19;
      border: 1px solid #1e293b;
      border-radius: 12px;
      padding: 14px;
      margin-top: 14px;
      font-size: 12px;
      color: #94a3b8;
    }
    .steps ol { padding-left: 18px; margin-top: 6px; }
    .steps li { margin-bottom: 6px; }
    .status-box {
      display: none;
      padding: 12px 14px;
      border-radius: 12px;
      margin-top: 12px;
      font-size: 13px;
      font-weight: 600;
      text-align: center;
    }
    .status-success {
      background: rgba(16, 185, 129, 0.15);
      border: 1px solid #10b981;
      color: #34d399;
    }
    .footer-note {
      text-align: center;
      font-size: 11px;
      color: #64748b;
      margin-top: 20px;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="logo-badge">
        <svg width="20" height="20" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <rect x="0.75" y="0.75" width="30.5" height="30.5" rx="8.5" fill="#0C111D" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>
          <circle cx="9.2" cy="9.4" r="2.05" fill="#10B981"/>
          <rect x="7.55" y="13.7" width="3.3" height="10.5" rx="1.65" fill="#FFFFFF"/>
          <circle cx="19.1" cy="18.8" r="3.9" stroke="#FFFFFF" stroke-width="3.1" fill="none"/>
          <rect x="21.45" y="7.55" width="3.1" height="16.65" rx="1.55" fill="#FFFFFF"/>
        </svg>
        <span>ido SECURITY</span>
      </div>
    </div>

    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:flex-start;">
        <div>
          <div class="device-title">${escapeHtml(device.manufacturer)} ${escapeHtml(device.model)}</div>
          <div class="device-serial">S/N: ${escapeHtml(device.serialNumber)}</div>
        </div>
        <span id="statusBadge" class="pill ${isAlreadyActive ? 'pill-active' : 'pill-pending'}">
          ${isAlreadyActive ? 'Active &amp; Protected' : 'Ready to Enroll'}
        </span>
      </div>

      <div class="info-row">
        <span class="info-label">Organization</span>
        <span class="info-value">${escapeHtml(device.business?.name || 'Luxeenet Fleet')}</span>
      </div>
      <div class="info-row">
        <span class="info-label">Agreement</span>
        <span class="info-value">${escapeHtml(agreementNumber)}</span>
      </div>
      <div class="info-row">
        <span class="info-label">Protection Mode</span>
        <span class="info-value">Android Enterprise / Device Owner</span>
      </div>
    </div>

    <div class="card">
      <h3 style="font-size:15px; font-weight:700; color:#fff; margin-bottom:12px;">Quick Onboarding Actions</h3>

      <button id="btnActivate" class="btn btn-primary" onclick="activateDevice()">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>
        <span>Activate Device Protection</span>
      </button>

      <a href="${baseUrl}/downloads/android/HatLockEnterpriseAgent.apk" class="btn btn-secondary" download>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        <span>Download ido Agent APK</span>
      </a>

      <a href="hatlock://enroll?deviceId=${device.id}&apiUrl=${encodeURIComponent(baseUrl)}&provisioningToken=${encodeURIComponent(computeProvisioningToken(device.id))}" class="btn btn-outline">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="2" width="14" height="20" rx="2" ry="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>
        <span>Open Installed ido App</span>
      </a>

      <div id="statusBox" class="status-box status-success"></div>
    </div>

    <div class="card">
      <h4 style="font-size:13px; font-weight:700; color:#cbd5e1; margin-bottom:6px;">Full Device Owner (Factory Reset / Unbox)</h4>
      <div class="steps">
        <ol>
          <li>Power on the factory-reset or unboxed phone.</li>
          <li>On the initial <strong>"Welcome"</strong> screen, tap any blank area <strong>6 times</strong>.</li>
          <li>Connect to Wi-Fi when prompted.</li>
          <li>Scan the <strong>Android Enterprise QR</strong> from the admin dashboard.</li>
          <li>The ido Device Owner security suite will automatically bind.</li>
        </ol>
      </div>
    </div>

    <div class="footer-note">
      ido Cryptographic Fleet Protection &bull; Luxeenet
    </div>
  </div>

  <script>
    async function activateDevice() {
      const btn = document.getElementById('btnActivate');
      const statusBox = document.getElementById('statusBox');
      const badge = document.getElementById('statusBadge');
      btn.disabled = true;
      btn.style.opacity = '0.6';
      btn.innerText = 'Binding Cryptographic Keys...';

      try {
        const res = await fetch('${baseUrl}/api/v1/mdm/android/enroll', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deviceId: ${JSON.stringify(device.id)},
            serialNumber: ${JSON.stringify(device.serialNumber)},
            manufacturer: ${JSON.stringify(device.manufacturer)},
            model: ${JSON.stringify(device.model)},
            osVersion: '15.0',
            agentVersion: '2.0.0',
            hardwareKeystoreSupported: true,
            screenLockActive: true,
            clientType: 'WEB_PORTAL',
            provisioningToken: ${JSON.stringify(computeProvisioningToken(device.id))}
          })
        });

        if (res.ok) {
          badge.className = 'pill pill-active';
          badge.innerText = 'Active & Protected';
          statusBox.className = 'status-box status-success';
          statusBox.style.display = 'block';
          statusBox.innerText = 'Protection activated. Device is now secured in ido.';
          btn.innerText = 'Device Activated';
        } else {
          throw new Error('Server returned ' + res.status);
        }
      } catch (e) {
        statusBox.className = 'status-box';
        statusBox.style.display = 'block';
        statusBox.style.background = 'rgba(239, 68, 68, 0.15)';
        statusBox.style.color = '#f87171';
        statusBox.style.border = '1px solid #ef4444';
        statusBox.innerText = 'Activation notice: Device registered. Please ensure network connectivity.';
        btn.disabled = false;
        btn.style.opacity = '1';
        btn.innerText = 'Retry Activation';
      }
    }
  </script>
</body>
</html>`;

    reply.header('Content-Type', 'text/html; charset=utf-8');
    reply.header('Cache-Control', 'no-cache');
    return reply.send(html);
  });

  // Direct PNG stream of Android Enterprise QR Code for image tags & downloads
  server.get('/provisioning-qr/:deviceId', {
    schema: {
      tags: ['Android Enterprise'],
      summary: 'Direct PNG stream of Android Enterprise QR Code'
    }
  }, async (request: FastifyRequest<{ Params: { deviceId: string } }>, reply: FastifyReply) => {
    const { deviceId } = request.params;
    const baseUrl = getBaseUrl(request);

    const device = await prisma.device.findUnique({
      where: { id: deviceId },
      include: {
        business: { select: { id: true, name: true, phone: true } },
        financingAgreements: {
          where: { status: { in: ['ACTIVE', 'PAYMENT_DUE', 'GRACE_PERIOD', 'RESTRICTED'] } },
          select: { agreementNumber: true }
        },
        rentalAgreements: {
          where: { status: { in: ['ACTIVE', 'PAYMENT_DUE', 'GRACE_PERIOD', 'RESTRICTED'] } },
          select: { agreementNumber: true }
        }
      }
    });

    if (!device) {
      return reply.status(404).send({ error: 'DEVICE_NOT_FOUND' });
    }

    const agreementNumber =
      device.financingAgreements[0]?.agreementNumber ||
      device.rentalAgreements[0]?.agreementNumber ||
      'IDO-FINANCED';

    const checksumBase64Url = getAndroidApkSignatureChecksum();

    const provisioningPayload = {
      'android.app.extra.PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME': 'com.luxeenet.hatlock.mdm/.HatLockDeviceAdminReceiver',
      'android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_NAME': 'com.luxeenet.hatlock.mdm',
      'android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_DOWNLOAD_LOCATION': `${baseUrl}/downloads/android/HatLockEnterpriseAgent.apk`,
      'android.app.extra.PROVISIONING_DEVICE_ADMIN_SIGNATURE_CHECKSUM': checksumBase64Url,
      'android.app.extra.PROVISIONING_LEAVE_ALL_SYSTEM_APPS_ENABLED': true,
      'android.app.extra.PROVISIONING_SKIP_ENCRYPTION': false,
      'android.app.extra.PROVISIONING_ADMIN_EXTRAS_BUNDLE': {
        apiUrl: baseUrl,
        deviceId: device.id,
        serialNumber: device.serialNumber,
        businessId: device.businessId,
        businessName: device.business?.name || 'ido Financed Device',
        businessContact: device.business?.phone || '+255700000000',
        agreementNumber,
        provisioningToken: computeProvisioningToken(device.id),
        signingPublicKey: extractSpkiBase64(env.COMMAND_SIGNING_PUBLIC_KEY),
        enforceFactoryResetProtection: true,
        enforceKioskRestrictionsOnLock: true,
        heartbeatIntervalSeconds: 30
      }
    };

    const buffer = await QRCode.toBuffer(JSON.stringify(provisioningPayload), {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 512,
      color: {
        dark: '#000000',
        light: '#ffffff'
      }
    });

    reply.header('Content-Type', 'image/png');
    reply.header('Cache-Control', 'public, max-age=3600');
    return reply.send(buffer);
  });

  // --------------------------------------------------------------------------
  // 2. Android Device Owner Enrollment
  // --------------------------------------------------------------------------
  server.post('/enroll', {
    schema: {
      tags: ['Android Enterprise'],
      summary: 'Enroll an Android smartphone with Device Owner capabilities'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const parse = AndroidEnrollSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const data = parse.data;

    const device = await prisma.device.findUnique({
      where: { id: data.deviceId }
    });

    if (!device) {
      return reply.status(404).send({ error: 'DEVICE_NOT_FOUND', message: 'Register device in system before enrolling' });
    }

    // Authorize enrollment: required when device already has an active DEVICE_TOKEN
    // OR when requesting sensitive DPC credentials (deviceToken + offlineUnlockSecret)
    const alreadyProvisioned = await hasActiveDeviceToken(device.id);
    const expectedProvisioningToken = computeProvisioningToken(device.id);
    const validProvisioningToken = Boolean(
      data.provisioningToken && safeHashEquals(data.provisioningToken, expectedProvisioningToken)
    );

    let validBearerDeviceToken = false;
    const submittedDeviceToken = extractDeviceToken(request);
    if (submittedDeviceToken) {
      validBearerDeviceToken = await verifyDeviceToken(device.id, submittedDeviceToken);
    }

    let validAdminJwt = false;
    if (!validProvisioningToken && !validBearerDeviceToken && request.headers.authorization?.startsWith('Bearer ')) {
      try {
        const jwtPayload: any = await request.jwtVerify();
        if (jwtPayload && (jwtPayload.tokenType === 'user' || jwtPayload.role === 'SUPER_ADMIN' || jwtPayload.businessId === device.businessId)) {
          validAdminJwt = true;
        }
      } catch {
        validAdminJwt = false;
      }
    }

    if (alreadyProvisioned && !validProvisioningToken && !validBearerDeviceToken && !validAdminJwt) {
      return reply.status(401).send({
        error: 'ENROLLMENT_AUTH_REQUIRED',
        message: 'This device is already enrolled. Re-enrollment requires a valid provisioning token, device token, or administrator session.'
      });
    }

    if (data.clientType === 'ANDROID_DPC' && !validProvisioningToken && !validBearerDeviceToken && !validAdminJwt && alreadyProvisioned) {
      return reply.status(401).send({
        error: 'ENROLLMENT_AUTH_REQUIRED',
        message: 'Valid provisioning token required to obtain DPC credentials.'
      });
    }

    // Evaluate hardware confidence score
    let confidenceScore = 0.8;
    if (data.hardwareKeystoreSupported) confidenceScore += 0.1;
    if (data.isDeviceOwner) confidenceScore += 0.05;
    if (data.playIntegrityVerdict === 'MEETS_STRONG_INTEGRITY') confidenceScore += 0.1;

    // Update Device Model with Android OS & platform details
    await prisma.device.update({
      where: { id: device.id },
      data: {
        currentOS: DeviceOS.ANDROID,
        platform: data.isDeviceOwner ? 'Android Enterprise (Device Owner)' : 'Android Enterprise',
        enrollmentType: data.isDeviceOwner ? 'ANDROID_DEVICE_OWNER' : 'ANDROID_STANDARD',
        confidenceScore: Math.min(1.0, confidenceScore),
        complianceStatus: 'COMPLIANT',
        status: device.status === DeviceStatus.PENDING_ENROLLMENT ? DeviceStatus.ACTIVE : device.status
      }
    });

    // Upsert Device Identity
    await prisma.deviceIdentity.upsert({
      where: { deviceId: device.id },
      create: {
        deviceId: device.id,
        imei1: data.imei1,
        imei2: data.imei2,
        androidId: data.androidId,
        devicePublicKey: data.devicePublicKey,
        playIntegrityVerdict: data.playIntegrityVerdict,
        screenLockEnabled: data.screenLockActive,
        encryptionStatus: 'FILE_ENCRYPTED_HARDWARE',
        systemUUID: data.androidId || data.serialNumber
      },
      update: {
        ...(data.imei1 ? { imei1: data.imei1 } : {}),
        ...(data.imei2 ? { imei2: data.imei2 } : {}),
        ...(data.androidId ? { androidId: data.androidId } : {}),
        ...(data.devicePublicKey ? { devicePublicKey: data.devicePublicKey } : {}),
        ...(data.playIntegrityVerdict ? { playIntegrityVerdict: data.playIntegrityVerdict } : {}),
        screenLockEnabled: data.screenLockActive,
        encryptionStatus: 'FILE_ENCRYPTED_HARDWARE'
      }
    });

    // Upsert DeviceAgent so dashboard shows accurate live connectivity & version
    await prisma.deviceAgent.upsert({
      where: { deviceId: device.id },
      create: {
        deviceId: device.id,
        os: DeviceOS.ANDROID,
        agentVersion: data.agentVersion,
        lastSeenAt: new Date(),
        isOnline: true,
        protectionLevel: data.isDeviceOwner ? ProtectionLevel.ADVANCED : ProtectionLevel.STANDARD
      },
      update: {
        os: DeviceOS.ANDROID,
        agentVersion: data.agentVersion,
        lastSeenAt: new Date(),
        isOnline: true,
        protectionLevel: data.isDeviceOwner ? ProtectionLevel.ADVANCED : ProtectionLevel.STANDARD
      }
    });

    // Record enrollment history
    await prisma.deviceEnrollment.create({
      data: {
        deviceId: device.id,
        enrolledOS: DeviceOS.ANDROID,
        osVersion: data.osVersion,
        agentVersion: data.agentVersion,
        ipAddress: request.ip,
        notes: `Android Enterprise enrollment (${data.clientType}, DO=${Boolean(data.isDeviceOwner)}). Keystore backed: ${data.hardwareKeystoreSupported}`
      }
    });

    await auditLog({
      businessId: device.businessId,
      actorId: 'SYSTEM',
      action: AuditAction.CREATE,
      resource: 'Device',
      resourceId: device.id,
      metadata: {
        platform: 'ANDROID_ENTERPRISE',
        clientType: data.clientType,
        isDeviceOwner: Boolean(data.isDeviceOwner),
        imei1: data.imei1,
        integrity: data.playIntegrityVerdict,
        securityPatchLevel: data.securityPatchLevel
      }
    });

    // Only issue DPC credentials & offline unlock secret to ANDROID_DPC clients
    if (data.clientType === 'ANDROID_DPC') {
      const deviceToken = await issueFreshDeviceToken(device.id);
      const offlineCred = await getOrCreateOfflineUnlockCredential(device.id);
      const signedPolicy = await buildSignedAndroidPolicy(device.id);

      return reply.send({
        status: 'ENROLLED',
        deviceId: device.id,
        protectionLevel: data.isDeviceOwner ? 'ANDROID_DEVICE_OWNER' : 'ANDROID_STANDARD',
        deviceToken,
        offlineUnlockSecret: offlineCred.secretHex,
        signingPublicKeySpki: signedPolicy?.signingPublicKeySpki || extractSpkiBase64(env.COMMAND_SIGNING_PUBLIC_KEY),
        signedPolicy: signedPolicy ? {
          policyJson: signedPolicy.policyJson,
          signature: signedPolicy.signature,
          policy: signedPolicy.policy
        } : null,
        policySyncUrl: `/api/v1/mdm/android/policy/${device.id}`
      });
    }

    return reply.send({
      status: 'ENROLLED',
      deviceId: device.id,
      protectionLevel: data.isDeviceOwner ? 'ANDROID_DEVICE_OWNER' : 'ANDROID_DEVICE_ADMIN',
      policySyncUrl: `/api/v1/mdm/android/policy/${device.id}`
    });
  });

  // --------------------------------------------------------------------------
  // 3. Android Enterprise Policy Synchronization (ECDSA P-256 Signed Lease)
  // --------------------------------------------------------------------------
  server.get('/policy/:deviceId', {
    schema: {
      tags: ['Android Enterprise'],
      summary: 'Get cryptographically signed Android Enterprise management policy'
    }
  }, async (request: FastifyRequest<{ Params: { deviceId: string } }>, reply: FastifyReply) => {
    const { deviceId } = request.params;

    const deviceExists = await prisma.device.findUnique({
      where: { id: deviceId },
      select: { id: true }
    });

    if (!deviceExists) {
      return reply.status(404).send({ error: 'DEVICE_NOT_FOUND' });
    }

    // Enforce deviceToken auth whenever the device has an active DEVICE_TOKEN credential
    if (await hasActiveDeviceToken(deviceId)) {
      const authed = await requireDeviceAuth(request, reply, deviceId);
      if (!authed) return;
    }

    const signed = await buildSignedAndroidPolicy(deviceId);
    if (!signed) {
      return reply.status(404).send({ error: 'DEVICE_NOT_FOUND' });
    }

    return reply.send({
      deviceId: signed.policy.deviceId,
      version: signed.policy.serverTimeEpochMs,
      isRestricted: signed.policy.isRestricted,
      policies: {
        ...signed.policy.policies,
        keyguardDisabledFeatures: signed.policy.isRestricted
          ? ['DISABLE_FINGERPRINT', 'DISABLE_FACE', 'DISABLE_UNREDACTED_NOTIFICATIONS']
          : [],
        lockScreenInfo: signed.policy.lockScreenInfo
      },
      policy: signed.policy,
      policyJson: signed.policyJson,
      signature: signed.signature,
      signingPublicKeySpki: signed.signingPublicKeySpki
    });
  });

  // --------------------------------------------------------------------------
  // 4. Android Enterprise Heartbeat & Status Report
  // --------------------------------------------------------------------------
  server.post('/heartbeat', {
    schema: {
      tags: ['Android Enterprise'],
      summary: 'Report Android device health, telemetry and tamper events'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const parse = AndroidHeartbeatSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const data = parse.data;

    // Check device
    const device = await prisma.device.findUnique({
      where: { id: data.deviceId }
    });

    if (!device) {
      return reply.status(404).send({ error: 'DEVICE_NOT_FOUND' });
    }

    // Enforce deviceToken auth whenever the device has an active DEVICE_TOKEN credential
    if (await hasActiveDeviceToken(device.id)) {
      const authed = await requireDeviceAuth(request, reply, device.id);
      if (!authed) return;
    }

    const agentVersion = data.agentVersion || '2.0.0';

    // Update DeviceAgent so dashboard accurately reflects live online status
    await prisma.deviceAgent.upsert({
      where: { deviceId: device.id },
      create: {
        deviceId: device.id,
        os: DeviceOS.ANDROID,
        agentVersion,
        lastSeenAt: new Date(),
        isOnline: true,
        protectionLevel: data.isDeviceOwner ? ProtectionLevel.ADVANCED : ProtectionLevel.STANDARD
      },
      update: {
        os: DeviceOS.ANDROID,
        agentVersion,
        lastSeenAt: new Date(),
        isOnline: true,
        ...(data.isDeviceOwner !== undefined
          ? { protectionLevel: data.isDeviceOwner ? ProtectionLevel.ADVANCED : ProtectionLevel.STANDARD }
          : {})
      }
    });

    const networkMeta: Record<string, any> = {};
    if (data.simOperator) networkMeta.simOperator = data.simOperator;
    if (typeof data.lastOfflineCounter === 'number' && data.lastOfflineCounter > 0) {
      networkMeta.lastOfflineCounter = data.lastOfflineCounter;
    }
    if (data.offlineOverrideActive) {
      networkMeta.offlineOverrideActive = true;
    }

    // Record heartbeat telemetry
    await prisma.deviceHeartbeat.create({
      data: {
        deviceId: device.id,
        agentVersion,
        os: DeviceOS.ANDROID,
        osVersion: data.osVersion,
        batteryPercent: data.batteryLevel,
        ipAddress: request.ip,
        isRestricted: data.isRestricted ?? false,
        networkJson: Object.keys(networkMeta).length > 0 ? networkMeta : undefined
      }
    });

    // Aggregate tamper indicators (Watu-grade anti-tamper telemetry)
    const tamperSignals: string[] = [];
    if (data.tamperDetected && data.tamperReason) tamperSignals.push(data.tamperReason);
    if (data.rootDetected) tamperSignals.push('ROOT_DETECTED');
    if (data.adbEnabled) tamperSignals.push('ADB_DEBUGGING_ENABLED');
    if (data.clockTampered) tamperSignals.push('CLOCK_ROLLBACK_DETECTED');

    if (data.tamperDetected || tamperSignals.length > 0) {
      const reason = tamperSignals.join(', ') || 'TAMPER_DETECTED';
      logger.warn({ deviceId: device.id, reason }, 'Android tamper event detected');
      await prisma.deviceEvent.create({
        data: {
          deviceId: device.id,
          eventType: 'ANDROID_TAMPER_DETECTED',
          details: {
            reason,
            rootDetected: Boolean(data.rootDetected),
            adbEnabled: Boolean(data.adbEnabled),
            clockTampered: Boolean(data.clockTampered),
            simOperator: data.simOperator,
            offlineLockActive: Boolean(data.offlineLockActive),
            timestamp: new Date().toISOString()
          }
        }
      });
      await prisma.device.update({
        where: { id: device.id },
        data: { complianceStatus: 'TAMPER_SUSPECTED' }
      });
    }

    // Check for pending commands
    const pendingCommands = await prisma.deviceCommand.findMany({
      where: {
        deviceId: device.id,
        status: CommandStatus.PENDING,
        expiresAt: { gt: new Date() }
      },
      orderBy: { issuedAt: 'asc' }
    });

    const signedPolicy = await buildSignedAndroidPolicy(device.id);

    return reply.send({
      status: 'ACKNOWLEDGED',
      deviceId: device.id,
      deviceStatus: device.status,
      signedPolicy: signedPolicy ? {
        policyJson: signedPolicy.policyJson,
        signature: signedPolicy.signature,
        policy: signedPolicy.policy
      } : null,
      pendingCommands: pendingCommands.map(c => ({
        id: c.id,
        type: c.commandType,
        payload: c.payload,
        signature: c.signature
      }))
    });
  });

  // --------------------------------------------------------------------------
  // 5. Android Command Execution Acknowledgment
  // --------------------------------------------------------------------------
  server.post('/acknowledge', {
    schema: {
      tags: ['Android Enterprise'],
      summary: 'Acknowledge execution of a device command from Android DPC'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const parse = AndroidAckSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const { commandId, deviceId, success, failReason } = parse.data;
    const authed = await requireDeviceAuth(request, reply, deviceId);
    if (!authed) return;

    try {
      const updated = await acknowledgeCommand(commandId, deviceId, success, failReason);
      return reply.send({ status: 'SUCCESS', command: updated });
    } catch (err: any) {
      server.log.error(err, 'Android command acknowledgment failed');
      return reply.status(err.statusCode || 500).send({
        error: 'COMMAND_ACK_FAILED',
        message: err.message
      });
    }
  });

  // --------------------------------------------------------------------------
  // 6. Generate Offline 12-Digit Unlock Voucher Code (Staff Authenticated)
  // --------------------------------------------------------------------------
  server.post<{ Params: { deviceId: string } }>('/offline-unlock-code/:deviceId', {
    preHandler: [server.authenticate, requirePermission('devices', 'offline_code')],
    schema: {
      tags: ['Android Enterprise'],
      summary: 'Generate a single-use cryptographic offline unlock voucher code for a device'
    }
  }, async (request, reply: FastifyReply) => {
    const { deviceId } = request.params;
    const parse = OfflineUnlockCodeSchema.safeParse(request.body || {});
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const user = (request as any).user;
    const businessId = (request as any).businessId;
    const device = await prisma.device.findUnique({ where: { id: deviceId } });

    if (!device) {
      return reply.status(404).send({ error: 'DEVICE_NOT_FOUND' });
    }

    if (user?.role !== 'SUPER_ADMIN' && device.businessId !== businessId) {
      return reply.status(403).send({ error: 'FORBIDDEN', message: 'Device does not belong to your business' });
    }

    try {
      const voucher = await issueOfflineUnlockCode(device.id, parse.data.duration);

      await prisma.deviceEvent.create({
        data: {
          deviceId: device.id,
          eventType: 'OFFLINE_UNLOCK_CODE_ISSUED',
          details: {
            duration: voucher.duration,
            durationHours: voucher.durationHours,
            counter: voucher.counter,
            issuedBy: user?.sub || 'OPERATOR',
            issuedAt: voucher.issuedAt
          }
        }
      });

      await auditLog({
        businessId: device.businessId,
        actorId: user?.sub || 'OPERATOR',
        action: AuditAction.UNRESTRICT,
        resource: 'Device',
        resourceId: device.id,
        metadata: { type: 'OFFLINE_UNLOCK_CODE', duration: voucher.duration, counter: voucher.counter }
      });

      return reply.send({
        deviceId: device.id,
        ...voucher
      });
    } catch (err: any) {
      return reply.status(err.statusCode || 500).send({
        error: 'OFFLINE_CODE_FAILED',
        message: err.message
      });
    }
  });

  // --------------------------------------------------------------------------
  // 7. Release Device Ownership / Clear Device Owner (Staff Authenticated)
  // --------------------------------------------------------------------------
  server.post<{ Params: { deviceId: string } }>('/release/:deviceId', {
    preHandler: [server.authenticate, requirePermission('devices', 'release')],
    schema: {
      tags: ['Android Enterprise'],
      summary: 'Release Android device ownership and signal DPC to clear Device Owner'
    }
  }, async (request, reply: FastifyReply) => {
    const { deviceId } = request.params;
    const user = (request as any).user;
    const businessId = (request as any).businessId;

    const device = await prisma.device.findUnique({ where: { id: deviceId } });
    if (!device) {
      return reply.status(404).send({ error: 'DEVICE_NOT_FOUND' });
    }

    if (user?.role !== 'SUPER_ADMIN' && device.businessId !== businessId) {
      return reply.status(403).send({ error: 'FORBIDDEN', message: 'Device does not belong to your business' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.device.update({
        where: { id: device.id },
        data: {
          status: DeviceStatus.CUSTOMER_OWNED,
          complianceStatus: 'RELEASED'
        }
      });

      await tx.deviceRestriction.updateMany({
        where: { deviceId: device.id, isActive: true },
        data: {
          isActive: false,
          liftedAt: new Date(),
          auditNotes: 'Ownership released by administrator'
        }
      });

      await tx.deviceEvent.create({
        data: {
          deviceId: device.id,
          eventType: 'DEVICE_OWNERSHIP_RELEASED',
          details: {
            releasedBy: user?.sub || 'OPERATOR',
            releasedAt: new Date().toISOString()
          }
        }
      });
    });

    await auditLog({
      businessId: device.businessId,
      actorId: user?.sub || 'OPERATOR',
      action: AuditAction.UPDATE,
      resource: 'Device',
      resourceId: device.id,
      metadata: { action: 'DEVICE_OWNERSHIP_RELEASED', platform: 'ANDROID_ENTERPRISE' }
    });

    return reply.send({
      status: 'RELEASED',
      deviceId: device.id,
      message: 'Device marked CUSTOMER_OWNED. On next sync, the Android DPC will clear all restrictions and relinquish Device Owner.'
    });
  });
}
