/**
 * Outcome-specific POD fields. Each detail screen checks its fields before
 * moving on; the POD screen reads them again when it sends the POD.
 */
import {check, field} from '../../api';

export const quantityUnits = [
  {label: 'Cartons', value: 'CARTONS'},
  {label: 'Pallets', value: 'PALLETS'},
  {label: 'Bags', value: 'BAGS'},
  {label: 'Pieces', value: 'PIECES'},
];

export function partialFields() {
  const delivered = field.number('deliveredCount');
  const rejected = field.number('rejectedCount');
  check(delivered !== undefined, 'Enter the accepted count');
  check(rejected !== undefined && rejected > 0, 'Enter the rejected count');
  check(field.text('partialQuantityUnit'), 'Choose the unit');
  check(
    field.text('rejectedItemDescription'),
    'Describe which items were rejected',
  );
  check(field.text('discrepancyReason'), 'Choose the reason');
  check(field.text('discrepancyRemarks'), 'Add your note on the discrepancy');
  check(
    field.files('quantityMismatchPhotos').length >= 2,
    'Add at least 2 photos of the rejected items',
  );
  return {
    deliveredCount: Math.round(delivered),
    rejectedCount: Math.round(rejected),
    quantityUnit: field.text('partialQuantityUnit'),
    rejectedItemDescription: field.text('rejectedItemDescription'),
    discrepancyReason: field.text('discrepancyReason'),
    discrepancyRemarks: field.text('discrepancyRemarks'),
    quantityMismatchPhotos: field.files('quantityMismatchPhotos'),
  };
}

export function claimFields() {
  const maxTemp = field.number('excursionMaxTempRecordedCelsius');
  const minutes = field.number('excursionDurationMinutes');
  check(maxTemp !== undefined, 'Enter the highest temperature recorded');
  check(
    field.iso('excursionStartTimestamp'),
    'Choose when the excursion began',
  );
  check(minutes !== undefined, 'Enter how long the excursion lasted');
  check(field.text('excursionReason'), 'Choose the excursion reason');
  check(field.files('excursionPhotos').length, 'Add at least one photo');
  return {
    excursionCompartmentNumber: field.number('excursionCompartmentNumber') ?? 1,
    excursionMaxTempRecordedCelsius: maxTemp,
    excursionStartTimestamp: field.iso('excursionStartTimestamp'),
    excursionDurationMinutes: Math.round(minutes),
    excursionReason: field.text('excursionReason'),
    iotExcursionLogReference:
      field.text('iotExcursionLogReference') || undefined,
    receiverAcceptedUnderProtest: field.bool('receiverAcceptedUnderProtest'),
    claimRaisedByReceiver: field.bool('claimRaisedByReceiver'),
    receiverRemarks: field.text('claimReceiverRemarks') || undefined,
    excursionPhotos: field.files('excursionPhotos'),
  };
}

export function rejectionFields() {
  const total = field.number('totalRejectedCount');
  check(field.text('rejectionReason'), 'Choose the rejection reason');
  check(field.text('rejectionRemarks'), 'Add the receiver remarks');
  check(total !== undefined && total > 0, 'Enter the rejected count');
  check(field.text('rejectionQuantityUnit'), 'Choose the unit');
  check(
    field.files('rejectionPhotos').length,
    'Add at least one evidence photo',
  );
  return {
    rejectionReason: field.text('rejectionReason'),
    rejectionRemarks: field.text('rejectionRemarks'),
    totalRejectedCount: Math.round(total),
    quantityUnit: field.text('rejectionQuantityUnit'),
    rejectionPhotos: field.files('rejectionPhotos'),
    receiverRefusalLetterPhoto: field.file('receiverRefusalLetterPhoto'),
    cargoRetainedInTruck: field.bool('cargoRetainedInTruck'),
    iotExcursionLogReference:
      field.text('rejectionIotLogReference') || undefined,
  };
}
