type Connection = { saveData?: boolean; effectiveType?: string };
type DeviceNavigator = Navigator & { deviceMemory?: number; connection?: Connection };

// Hints affect decorative work only. Missing hints retain the balanced profile.
export function performanceProfile(): 'full' | 'balanced' | 'lightweight' {
  const device = navigator as DeviceNavigator;
  const connection = device.connection;
  if (connection?.saveData || ['slow-2g', '2g'].includes(connection?.effectiveType ?? '')
    || (device.hardwareConcurrency > 0 && device.hardwareConcurrency <= 2)
    || (device.deviceMemory !== undefined && device.deviceMemory <= 2)) return 'lightweight';
  if (device.hardwareConcurrency >= 8 && (device.deviceMemory ?? 0) >= 8
    && (!connection?.effectiveType || connection.effectiveType === '4g')) return 'full';
  return 'balanced';
}
