'use client';

import React from 'react';
import { Icon } from '@iconify/react';
import { SOLAR_ICON_DATA } from './solar-icon-data';

export interface SolarIconProps {
  className?: string;
  style?: React.CSSProperties;
  width?: number | string;
  height?: number | string;
  title?: string;
  'aria-hidden'?: boolean;
}

export function SolarIcon({
  name,
  className = 'w-4 h-4',
  style,
  width,
  height,
  title,
  ...rest
}: SolarIconProps & { name: string }) {
  const iconData = SOLAR_ICON_DATA[name];
  if (!iconData) return null;
  return (
    <Icon
      icon={iconData}
      className={className}
      style={style}
      width={width}
      height={height}
      aria-hidden={rest['aria-hidden'] ?? (title ? undefined : true)}
      aria-label={title}
    />
  );
}

export const Activity = (props: SolarIconProps) => <SolarIcon name="pulse-2-bold-duotone" {...props} />;
export const AlertCircle = (props: SolarIconProps) => <SolarIcon name="danger-circle-bold-duotone" {...props} />;
export const AlertTriangle = (props: SolarIconProps) => <SolarIcon name="danger-triangle-bold-duotone" {...props} />;
export const ArrowRight = (props: SolarIconProps) => <SolarIcon name="arrow-right-linear" {...props} />;
export const ArrowUpRight = (props: SolarIconProps) => <SolarIcon name="arrow-right-up-linear" {...props} />;
export const BadgeCheck = (props: SolarIconProps) => <SolarIcon name="verified-check-bold-duotone" {...props} />;
export const BarChart3 = (props: SolarIconProps) => <SolarIcon name="chart-2-bold-duotone" {...props} />;
export const Bell = (props: SolarIconProps) => <SolarIcon name="bell-bold-duotone" {...props} />;
export const Briefcase = (props: SolarIconProps) => <SolarIcon name="case-minimalistic-bold-duotone" {...props} />;
export const Building = (props: SolarIconProps) => <SolarIcon name="buildings-2-bold-duotone" {...props} />;
export const Building2 = (props: SolarIconProps) => <SolarIcon name="buildings-2-bold-duotone" {...props} />;
export const Calendar = (props: SolarIconProps) => <SolarIcon name="calendar-bold-duotone" {...props} />;
export const Camera = (props: SolarIconProps) => <SolarIcon name="camera-bold-duotone" {...props} />;
export const Check = (props: SolarIconProps) => <SolarIcon name="unread-linear" {...props} />;
export const CheckCheck = (props: SolarIconProps) => <SolarIcon name="check-read-bold-duotone" {...props} />;
export const CheckCircle2 = (props: SolarIconProps) => <SolarIcon name="check-circle-bold-duotone" {...props} />;
export const ChevronLeft = (props: SolarIconProps) => <SolarIcon name="alt-arrow-left-linear" {...props} />;
export const ChevronRight = (props: SolarIconProps) => <SolarIcon name="alt-arrow-right-linear" {...props} />;
export const Clock = (props: SolarIconProps) => <SolarIcon name="clock-circle-bold-duotone" {...props} />;
export const Copy = (props: SolarIconProps) => <SolarIcon name="copy-linear" {...props} />;
export const Cpu = (props: SolarIconProps) => <SolarIcon name="cpu-bolt-bold-duotone" {...props} />;
export const CreditCard = (props: SolarIconProps) => <SolarIcon name="card-2-bold-duotone" {...props} />;
export const DollarSign = (props: SolarIconProps) => <SolarIcon name="banknote-2-bold-duotone" {...props} />;
export const Download = (props: SolarIconProps) => <SolarIcon name="download-minimalistic-linear" {...props} />;
export const Edit2 = (props: SolarIconProps) => <SolarIcon name="pen-2-linear" {...props} />;
export const ExternalLink = (props: SolarIconProps) => <SolarIcon name="square-top-down-linear" {...props} />;
export const Eye = (props: SolarIconProps) => <SolarIcon name="eye-linear" {...props} />;
export const EyeOff = (props: SolarIconProps) => <SolarIcon name="eye-closed-linear" {...props} />;
export const FileCode = (props: SolarIconProps) => <SolarIcon name="file-code-bold-duotone" {...props} />;
export const FileText = (props: SolarIconProps) => <SolarIcon name="document-text-bold-duotone" {...props} />;
export const Filter = (props: SolarIconProps) => <SolarIcon name="filter-linear" {...props} />;
export const Info = (props: SolarIconProps) => <SolarIcon name="info-circle-bold-duotone" {...props} />;
export const Key = (props: SolarIconProps) => <SolarIcon name="key-minimalistic-2-bold-duotone" {...props} />;
export const KeyRound = (props: SolarIconProps) => <SolarIcon name="key-minimalistic-2-bold-duotone" {...props} />;
export const Laptop = (props: SolarIconProps) => <SolarIcon name="laptop-minimalistic-bold-duotone" {...props} />;
export const Layers = (props: SolarIconProps) => <SolarIcon name="layers-bold-duotone" {...props} />;
export const Lock = (props: SolarIconProps) => <SolarIcon name="lock-keyhole-bold-duotone" {...props} />;
export const LogOut = (props: SolarIconProps) => <SolarIcon name="logout-2-linear" {...props} />;
export const Mail = (props: SolarIconProps) => <SolarIcon name="letter-bold-duotone" {...props} />;
export const MapPin = (props: SolarIconProps) => <SolarIcon name="map-point-bold-duotone" {...props} />;
export const Maximize2 = (props: SolarIconProps) => <SolarIcon name="maximize-square-minimalistic-linear" {...props} />;
export const Minimize2 = (props: SolarIconProps) => <SolarIcon name="minimize-square-minimalistic-linear" {...props} />;
export const Menu = (props: SolarIconProps) => <SolarIcon name="hamburger-menu-linear" {...props} />;
export const Moon = (props: SolarIconProps) => <SolarIcon name="moon-stars-bold-duotone" {...props} />;
export const PackageCheck = (props: SolarIconProps) => <SolarIcon name="box-minimalistic-bold-duotone" {...props} />;
export const Palette = (props: SolarIconProps) => <SolarIcon name="palette-round-bold-duotone" {...props} />;
export const Phone = (props: SolarIconProps) => <SolarIcon name="phone-bold-duotone" {...props} />;
export const Plus = (props: SolarIconProps) => <SolarIcon name="add-circle-linear" {...props} />;
export const QrCode = (props: SolarIconProps) => <SolarIcon name="qr-code-bold-duotone" {...props} />;
export const RefreshCw = (props: SolarIconProps) => <SolarIcon name="refresh-linear" {...props} />;
export const Repeat = (props: SolarIconProps) => <SolarIcon name="repeat-bold-duotone" {...props} />;
export const RotateCcw = (props: SolarIconProps) => <SolarIcon name="restart-bold-duotone" {...props} />;
export const Save = (props: SolarIconProps) => <SolarIcon name="diskette-bold-duotone" {...props} />;
export const Search = (props: SolarIconProps) => <SolarIcon name="magnifer-line-duotone" {...props} />;
export const Send = (props: SolarIconProps) => <SolarIcon name="plain-2-bold-duotone" {...props} />;
export const Shield = (props: SolarIconProps) => <SolarIcon name="shield-bold-duotone" {...props} />;
export const ShieldAlert = (props: SolarIconProps) => <SolarIcon name="shield-warning-bold-duotone" {...props} />;
export const ShieldCheck = (props: SolarIconProps) => <SolarIcon name="shield-check-bold-duotone" {...props} />;
export const Sliders = (props: SolarIconProps) => <SolarIcon name="tuning-2-bold-duotone" {...props} />;
export const Smartphone = (props: SolarIconProps) => <SolarIcon name="smartphone-2-bold-duotone" {...props} />;
export const Sun = (props: SolarIconProps) => <SolarIcon name="sun-2-bold-duotone" {...props} />;
export const Tablet = (props: SolarIconProps) => <SolarIcon name="tablet-bold-duotone" {...props} />;
export const Terminal = (props: SolarIconProps) => <SolarIcon name="programming-bold-duotone" {...props} />;
export const Trash2 = (props: SolarIconProps) => <SolarIcon name="trash-bin-minimalistic-linear" {...props} />;
export const TrendingUp = (props: SolarIconProps) => <SolarIcon name="graph-up-bold-duotone" {...props} />;
export const Unlock = (props: SolarIconProps) => <SolarIcon name="lock-keyhole-unlocked-bold-duotone" {...props} />;
export const User = (props: SolarIconProps) => <SolarIcon name="user-rounded-bold-duotone" {...props} />;
export const UserCheck = (props: SolarIconProps) => <SolarIcon name="user-check-rounded-bold-duotone" {...props} />;
export const UserPlus = (props: SolarIconProps) => <SolarIcon name="user-plus-rounded-bold-duotone" {...props} />;
export const Users = (props: SolarIconProps) => <SolarIcon name="users-group-rounded-bold-duotone" {...props} />;
export const Wifi = (props: SolarIconProps) => <SolarIcon name="wi-fi-router-bold-duotone" {...props} />;
export const WifiOff = (props: SolarIconProps) => <SolarIcon name="wi-fi-router-minimalistic-linear" {...props} />;
export const X = (props: SolarIconProps) => <SolarIcon name="close-linear" {...props} />;
export const XCircle = (props: SolarIconProps) => <SolarIcon name="close-circle-bold-duotone" {...props} />;
export const Zap = (props: SolarIconProps) => <SolarIcon name="bolt-bold-duotone" {...props} />;
