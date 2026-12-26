// Cryptographically Signed Android Enterprise Policy Leases
// Zero-loophole ECDSA P-256 signed policy payloads compatible with Java SHA256withECDSA

import * as crypto from 'crypto';

export interface AndroidPolicyRules {
  disallowFactoryReset: boolean;
  disallowSafeBoot: boolean;
  disallowDebugging: boolean;
  disallowAddUser: boolean;
  disallowConfigDateTime: boolean;
  disallowUsbFileTransfer: boolean;
  disallowCamera: boolean;
  disallowInstallUnknownSources: boolean;
  kioskModeEnabled: boolean;
  kioskPackage: string | null;
}

export interface AndroidSignedPolicyPayload {
  deviceId: string;
  serverTimeEpochMs: number;
  paidUntilEpochMs: number | null;
  graceUntilEpochMs: number | null;
  isRestricted: boolean;
  isReleased: boolean;
  agreementNumber: string;
  agreementType: 'HIRE_PURCHASE' | 'RENTAL' | 'NONE';
  businessName: string;
  businessContact: string;
  outstandingBalanceTZS: number;
  nextDueAmountTZS: number;
  nextDueDateIso: string | null;
  paymentInstructions: string;
  lockScreenInfo: string;
  frpGoogleAccountIds: string[];
  policies: AndroidPolicyRules;
  nonce: string;
  expiresAtEpochMs: number;
}

export interface SignedAndroidPolicyBundle {
  policy: AndroidSignedPolicyPayload;
  policyJson: string;
  signature: string;
  signingPublicKeySpki: string;
}

export function extractSpkiBase64(pem: string): string {
  return pem
    .replace(/-----BEGIN PUBLIC KEY-----/g, '')
    .replace(/-----END PUBLIC KEY-----/g, '')
    .replace(/\\n/g, '')
    .replace(/\s+/g, '')
    .trim();
}

export function signAndroidPolicy(
  policy: AndroidSignedPolicyPayload,
  privateKeyPem: string
): { policyJson: string; signature: string } {
  const policyJson = JSON.stringify(policy);
  const signer = crypto.createSign('SHA256');
  signer.update(policyJson, 'utf8');
  signer.end();
  const signature = signer.sign(privateKeyPem, 'base64');
  return { policyJson, signature };
}

export function verifyAndroidPolicy(
  policyJson: string,
  signatureBase64: string,
  publicKeyPem: string
): boolean {
  try {
    const verifier = crypto.createVerify('SHA256');
    verifier.update(policyJson, 'utf8');
    verifier.end();
    return verifier.verify(publicKeyPem, signatureBase64, 'base64');
  } catch {
    return false;
  }
}

export function parseFrpAccountIds(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function buildSignedAndroidPolicy(deviceId: string): Promise<SignedAndroidPolicyBundle | null> {
  const [{ prisma }, { env }, { DeviceStatus }] = await Promise.all([
    import('../lib/prisma.js'),
    import('../lib/env.js'),
    import('@prisma/client')
  ]);

  const device = await prisma.device.findUnique({
    where: { id: deviceId },
    include: {
      business: { select: { name: true, phone: true } },
      restrictions: {
        where: { isActive: true },
        orderBy: { restrictedAt: 'desc' }
      },
      financingAgreements: {
        where: { status: { in: ['ACTIVE', 'PAYMENT_DUE', 'GRACE_PERIOD', 'RESTRICTED', 'PAYMENT_VERIFICATION'] } },
        include: {
          instalments: {
            orderBy: { dueDate: 'asc' }
          }
        },
        orderBy: { createdAt: 'desc' }
      },
      rentalAgreements: {
        where: { status: { in: ['ACTIVE', 'PAYMENT_DUE', 'GRACE_PERIOD', 'RESTRICTED'] } },
        include: {
          rentalCharges: {
            orderBy: { dueDate: 'asc' }
          }
        },
        orderBy: { createdAt: 'desc' }
      }
    }
  });

  if (!device) return null;

  const now = Date.now();
  const isReleased = device.status === DeviceStatus.CUSTOMER_OWNED;
  const activeRestriction = device.restrictions[0] || null;
  const isRestricted = !isReleased && (device.status === DeviceStatus.RESTRICTED || device.restrictions.length > 0);

  const hp = device.financingAgreements[0] || null;
  const rental = device.rentalAgreements[0] || null;

  let agreementNumber = 'HATLOCK-SECURED';
  let agreementType: 'HIRE_PURCHASE' | 'RENTAL' | 'NONE' = 'NONE';
  let outstandingBalanceTZS = 0;
  let nextDueAmountTZS = 0;
  let paidUntilEpochMs: number | null = null;
  let graceUntilEpochMs: number | null = null;
  let nextDueDateIso: string | null = null;

  if (hp && !isReleased) {
    agreementNumber = hp.agreementNumber;
    agreementType = 'HIRE_PURCHASE';
    const graceDays = hp.gracePeriodDays ?? 3;
    const unpaid = (hp.instalments || []).filter((inst) => !inst.isPaid);
    outstandingBalanceTZS = unpaid.reduce(
      (sum, inst) => sum + Math.max(0, Number(inst.totalAmountTZS) - Number(inst.paidAmountTZS)),
      0
    );
    const nextInst = unpaid[0];
    if (nextInst) {
      nextDueAmountTZS = Math.max(0, Number(nextInst.totalAmountTZS) - Number(nextInst.paidAmountTZS));
      const dueMs = new Date(nextInst.dueDate).getTime();
      paidUntilEpochMs = dueMs;
      graceUntilEpochMs = nextInst.gracePeriodEndsAt
        ? new Date(nextInst.gracePeriodEndsAt).getTime()
        : dueMs + graceDays * 86_400_000;
      nextDueDateIso = new Date(nextInst.dueDate).toISOString();
    }
  } else if (rental && !isReleased) {
    agreementNumber = rental.agreementNumber;
    agreementType = 'RENTAL';
    const graceDays = rental.gracePeriodDays ?? 3;
    const unpaid = (rental.rentalCharges || []).filter((c) => !c.isPaid);
    outstandingBalanceTZS = unpaid.reduce(
      (sum, c) => sum + Math.max(0, Number(c.amountTZS) - Number(c.paidAmountTZS)),
      0
    );
    const nextCharge = unpaid[0];
    if (nextCharge) {
      nextDueAmountTZS = Math.max(0, Number(nextCharge.amountTZS) - Number(nextCharge.paidAmountTZS));
      const dueMs = new Date(nextCharge.dueDate).getTime();
      paidUntilEpochMs = dueMs;
      graceUntilEpochMs = nextCharge.gracePeriodEndsAt
        ? new Date(nextCharge.gracePeriodEndsAt).getTime()
        : dueMs + graceDays * 86_400_000;
      nextDueDateIso = new Date(nextCharge.dueDate).toISOString();
    }
  }

  const businessName = device.business?.name || 'HatLock Financed Device';
  const businessContact = device.business?.phone || '+255 700 000 000';
  const paymentInstructions =
    activeRestriction?.paymentInstructions ||
    `Make your payment via HatPesa / SonicPesa mobile money referencing ${agreementNumber}, or contact ${businessName} at ${businessContact}.`;

  const lockScreenInfo = isReleased
    ? `Ownership released by ${businessName}. Thank you!`
    : isRestricted
      ? `DEVICE LOCKED FOR PAYMENT. Agreement ${agreementNumber}. Balance due: TZS ${Math.round(outstandingBalanceTZS).toLocaleString()}. Contact ${businessName} at ${businessContact}.`
      : `Protected by ${businessName} (${agreementNumber})`;

  const policy: AndroidSignedPolicyPayload = {
    deviceId: device.id,
    serverTimeEpochMs: now,
    paidUntilEpochMs,
    graceUntilEpochMs,
    isRestricted,
    isReleased,
    agreementNumber,
    agreementType,
    businessName,
    businessContact,
    outstandingBalanceTZS: Math.round(outstandingBalanceTZS),
    nextDueAmountTZS: Math.round(nextDueAmountTZS),
    nextDueDateIso,
    paymentInstructions,
    lockScreenInfo,
    frpGoogleAccountIds: parseFrpAccountIds(process.env.ANDROID_FRP_ACCOUNT_IDS),
    policies: {
      disallowFactoryReset: !isReleased,
      disallowSafeBoot: !isReleased,
      disallowDebugging: !isReleased,
      disallowAddUser: !isReleased,
      disallowConfigDateTime: !isReleased,
      disallowUsbFileTransfer: isRestricted,
      disallowCamera: isRestricted,
      disallowInstallUnknownSources: !isReleased,
      kioskModeEnabled: isRestricted,
      kioskPackage: isRestricted ? 'com.luxeenet.hatlock.mdm' : null
    },
    nonce: crypto.randomBytes(16).toString('hex'),
    expiresAtEpochMs: now + 7 * 86_400_000
  };

  const { policyJson, signature } = signAndroidPolicy(policy, env.COMMAND_SIGNING_PRIVATE_KEY);
  const signingPublicKeySpki = extractSpkiBase64(env.COMMAND_SIGNING_PUBLIC_KEY);

  return {
    policy,
    policyJson,
    signature,
    signingPublicKeySpki
  };
}
