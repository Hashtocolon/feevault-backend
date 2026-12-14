import React from 'react';
import {Button, Card, Heading} from '../../components';
import {go} from '../../navigation/navigation';
import type {ScreenId} from '../../navigation/routes';

const links: {id: ScreenId; label: string}[] = [
  {id: 'vehicleStatus', label: 'My vehicle'},
  {id: 'compliance', label: 'Compliance calendar'},
  {id: 'fleet', label: 'Fleet workbench'},
  {id: 'availability', label: 'Availability (Soon)'},
  {id: 'notifications', label: 'Notifications'},
  {id: 'support', label: 'Support'},
];

/** Screens the design only reaches from its desktop sidebar. */
export function MoreLinks() {
  return (
    <Card>
      <Heading>More</Heading>
      {links.map(({id, label}) => (
        <Button
          key={id}
          label={label}
          onPress={() => go(id)}
          variant="outline"
        />
      ))}
    </Card>
  );
}
