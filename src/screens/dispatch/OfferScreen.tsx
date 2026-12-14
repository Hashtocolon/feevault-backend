import React from 'react';
import {
  Button,
  Card,
  Grid,
  Heading,
  Hero,
  IconLabel,
  ListItem,
  Muted,
  Notice,
  Pill,
  Row,
  Screen,
  SelectField,
  Stat,
  Strong,
  Subtitle,
  Title,
} from '../../components';
import {
  check,
  currentPosition,
  field,
  getSession,
  goToStep,
  offers,
  setActiveTrip,
  updateSession,
  useApiData,
  useSubmit,
} from '../../api';
import type {TripOffer} from '../../api';
import {formatSeconds, useCountdown} from '../../hooks/useCountdown';
import {go} from '../../navigation/navigation';
import {toast} from '../../state/toastStore';
import {inr, label} from '../../utils/format';

const declineReasons = [
  {label: 'Vehicle unavailable / occupied', value: 'VEHICLE_UNAVAILABLE'},
  {label: 'Outside operating corridor', value: 'OUTSIDE_OPERATING_CORRIDOR'},
  {label: 'Insufficient payload / volume', value: 'INSUFFICIENT_CAPACITY'},
  {label: 'Rest / driver unavailable', value: 'REST_DRIVER_UNAVAILABLE'},
  {label: 'Vehicle / reefer maintenance', value: 'VEHICLE_MAINTENANCE'},
  {label: 'Other operational reason', value: 'OTHER'},
];

function OfferDetails({offer}: {offer: TripOffer}) {
  const {left} = useCountdown(offer.expiresInSeconds);
  const {busy, run} = useSubmit();
  const {route, commercials, refrigeration, cargo} = offer;

  const accept = () =>
    run(async () => {
      const position = await currentPosition();
      const {data, message} = await offers.accept(offer.tripId, {
        acceptedAtLatitude: position?.latitude,
        acceptedAtLongitude: position?.longitude,
      });
      setActiveTrip(offer.tripId);
      updateSession({offer: null});
      toast(message || 'Trip accepted');
      goToStep(data?.nextStep, 'pretrip');
    });

  const decline = () =>
    run(async () => {
      const reason = field.text('declineReason');
      check(reason, 'Select a decline reason');
      const {message} = await offers.decline(offer.tripId, {
        declineReason: reason,
        declineRemarks: field.text('declineRemarks') || undefined,
      });
      updateSession({offer: null});
      toast(message || 'Offer declined');
      go('home');
    });

  return (
    <>
      <Row>
        <Title>Trip offer</Title>
        <Pill label={left ? formatSeconds(left) : 'Expired'} tone="warn" />
      </Row>
      <Subtitle>Accept before the timer ends, or the offer moves on.</Subtitle>
      <Hero>
        <Row>
          <Pill label="FTL · Dedicated vehicle" tone="lime" />
          <Muted light>{`Trip ${offer.tripId}`}</Muted>
        </Row>
        <Title light>{cargo.category}</Title>
        <Muted light>
          {`Pickup: ${route.pickup.window} · Delivery: ${route.drop.window}`}
        </Muted>
      </Hero>
      <Grid>
        <Stat
          label="Partner earning · net"
          value={inr(commercials.netPartnerEarning)}
          note={
            commercials.fuelAdvanceEligible
              ? `Fuel advance ${inr(commercials.fuelAdvanceEligible)}`
              : undefined
          }
        />
        <Stat
          label="Total distance"
          value={`${route.drop.totalTripDistanceKm} km`}
          note={`To pickup: ${route.pickup.deadheadDistanceKm} km`}
        />
      </Grid>
      <Card>
        <Heading>Load & cooling</Heading>
        <ListItem
          title={cargo.category}
          subtitle={`Setpoint: ${refrigeration.targetTemperatureCelsius}°C`}
          status={label(refrigeration.coolingMode)}
          tone="info"
        />
        <Row>
          <Muted>Weight</Muted>
          <Strong>{`${cargo.totalWeightKg.toLocaleString('en-IN')} kg`}</Strong>
        </Row>
        {cargo.packaging ? (
          <Row>
            <Muted>Packaging</Muted>
            <Strong>{cargo.packaging}</Strong>
          </Row>
        ) : null}
        {offer.compliance?.ewayBillStatus ? (
          <Row>
            <Muted>E-way bill</Muted>
            <Strong>{label(offer.compliance.ewayBillStatus)}</Strong>
          </Row>
        ) : null}
      </Card>
      <Card>
        <Heading>Route</Heading>
        <IconLabel icon="pin">
          <Muted>{route.pickup.address}</Muted>
        </IconLabel>
        <IconLabel icon="arrowDown">
          <Muted>{`${route.drop.totalTripDistanceKm} km`}</Muted>
        </IconLabel>
        <IconLabel icon="pin">
          <Muted>{route.drop.address}</Muted>
        </IconLabel>
      </Card>
      <SelectField
        name="declineReason"
        label="Decline reason (only if declining)"
        options={declineReasons}
      />
      <Grid>
        <Button
          busy={busy}
          label="Decline"
          variant="danger"
          onPress={decline}
        />
        <Button
          busy={busy}
          disabled={left === 0}
          label="Accept offer"
          onPress={accept}
        />
      </Grid>
    </>
  );
}

export function OfferScreen() {
  // Offers arrive by push; the screen shows the latest one in the session.
  const {data: offer} = useApiData(async () => getSession().offer);
  return (
    <Screen>
      {offer ? (
        <OfferDetails key={offer.tripId} offer={offer} />
      ) : (
        <>
          <Title>Trip offers</Title>
          <Notice>
            No offer right now. Stay online on the Home tab to receive FTL
            offers near you.
          </Notice>
          <Button
            label="Go to Home"
            variant="soft"
            onPress={() => go('home')}
          />
        </>
      )}
    </Screen>
  );
}
