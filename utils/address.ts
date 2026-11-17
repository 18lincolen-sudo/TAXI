const BUILDING_NUMBER_PATTERN = /^(?:\d+[A-Za-z\u05D0-\u05EA]?(?:[-/]\d+[A-Za-z\u05D0-\u05EA]?)?)?$/u;

export const formatAddressWithBuildingNumber = (address: string, buildingNumber = ''): string => {
  const streetAddress = String(address || '').trim().replace(/\s+/g, ' ');
  const number = String(buildingNumber || '').trim();
  if (!number) return streetAddress;

  const escapedNumber = number.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`(?:^|[\\s,])${escapedNumber}$`, 'iu').test(streetAddress)) {
    return streetAddress;
  }
  return [streetAddress, number].filter(Boolean).join(' ');
};

export { BUILDING_NUMBER_PATTERN };
