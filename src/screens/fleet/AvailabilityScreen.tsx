import React, {useEffect, useState} from 'react';
import {
  LoadState,
  Notice,
  Screen,
  Subtitle,
  Title,
} from '../../components';
import {home, useApiData} from '../../api';
import {DutyCard} from '../dispatch/DutyCard';

/**
 * Phase 1 has one availability control: the duty status (API 9.2). An
 * availability calendar and corridor preferences are not in the API yet.
 */
export function AvailabilityScreen() {
  const {data, error, loading, reload} = useApiData(
    async () => (await home.dashboard()).data,
  );
  const [online, setOnline] = useState(false);

  useEffect(() => {
    if (data) {
      setOnline(data.dutyStatus === 'ONLINE');
    }
  }, [data]);

  return (
    <Screen>
      <Title>Working availability</Title>
      <Subtitle>
        Go online to receive FTL dispatch offers near you, and offline when you
        rest.
      </Subtitle>
      <LoadState error={error} loading={loading && !data} onRetry={reload} />
      {data ? <DutyCard online={online} onChange={setOnline} /> : null}
      <Notice>
        An availability calendar, working days and preferred corridors come
        after the Phase 1 launch. To skip a load outside your corridor, decline
        the offer with the reason "Outside operating corridor".
      </Notice>
    </Screen>
  );
}
