export const normalizeVehiclePlate = (plate: string) => plate.replace(/\D/g, '').slice(0, 8);

export const TEST_EXPIRY_LABEL = 'תוקף הטסט';

export const vehicleStatusLabel = (status?: string) => ({
  verified: 'מונית פעילה',
  expired_test: 'תוקף פג',
  not_found: 'לא נמצא במאגר',
  not_taxi: 'לא מונית',
  cancelled: 'רכב מבוטל',
  unavailable: 'המאגר לא זמין',
  unavailable_expiry: 'תוקף לא זמין',
  invalid_plate: 'לוחית לא תקינה',
  skipped: 'לא נבדק'
}[status || 'skipped'] || 'לא אומת, ייבדק ידנית');

export const hasVehicleFlag = (flags: string[] | string | undefined, flag: string) => {
  if (Array.isArray(flags)) return flags.includes(flag);
  return String(flags || '').split(/[|,]/).some(value => value.trim() === flag);
};

const parseVehicleDate = (value?: string) => {
  if (!value) return null;
  const isoDate = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoDate) {
    const date = new Date(Number(isoDate[1]), Number(isoDate[2]) - 1, Number(isoDate[3]));
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const formatVehicleDate = (value?: string) => {
  const date = parseVehicleDate(value);
  if (!date) return value || '—';
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
};

export const daysUntilVehicleTest = (value?: string) => {
  const date = parseVehicleDate(value);
  if (!date) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  date.setHours(0, 0, 0, 0);
  return Math.ceil((date.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
};
