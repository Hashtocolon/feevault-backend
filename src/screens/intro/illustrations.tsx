import React from 'react';
import Svg, {Circle, G, Line, Path, Rect, Text} from 'react-native-svg';
import {brand} from '../../theme';

const WHITE = '#fff';
const BLUE = '#2f6bff';
const GREEN = '#14b86a';
const GREY = '#5f757e';

type IllustrationProps = {width: number};

/** Reefer truck travelling from pickup (A1) to delivery (B1). */
export function TruckIllustration({width}: IllustrationProps) {
  return (
    <Svg height={(width * 360) / 590} viewBox="57 465 590 360" width={width}>
      <Path
        d="M227 523C310 466 415 466 500 528"
        fill="none"
        stroke={WHITE}
        strokeDasharray="4 16"
        strokeLinecap="round"
        strokeWidth={6}
      />
      <Circle cx={195} cy={547} fill={brand.accent} r={32} />
      <Circle cx={525} cy={547} fill={brand.green} r={32} />
      <G fill={brand.ink} fontSize={23} fontWeight="bold" textAnchor="middle">
        <Text x={195} y={555}>
          A1
        </Text>
        <Text x={525} y={555}>
          B1
        </Text>
      </G>
      <Rect
        fill={brand.accent}
        height={15}
        rx={7.5}
        width={68}
        x={83}
        y={626}
      />
      <Rect fill={brand.green} height={15} rx={7.5} width={87} x={64} y={663} />
      <Rect
        fill={brand.accent}
        height={15}
        rx={7.5}
        width={57}
        x={94}
        y={701}
      />
      <Rect fill={WHITE} height={172} rx={24} width={281} x={169} y={600} />
      <Path
        d="M461 645H522Q540 645 551 660L582 704Q592 718 592 736V772H461Z"
        fill={WHITE}
      />
      <Path
        d="M484 660H515Q525 660 531 669L551 701H484Z"
        fill={brand.background}
      />
      <Path
        d="M268 686H351M289 650L330 722M330 650L289 722"
        stroke={BLUE}
        strokeLinecap="round"
        strokeWidth={8}
      />
      <Circle cx={240} cy={772} fill={brand.ink} r={34} />
      <Circle cx={240} cy={772} fill={WHITE} r={13} />
      <Circle cx={525} cy={772} fill={brand.ink} r={34} />
      <Circle cx={525} cy={772} fill={WHITE} r={13} />
      <Line
        stroke={brand.soft}
        strokeLinecap="round"
        strokeOpacity={0.5}
        strokeWidth={9}
        x1={84}
        x2={636}
        y1={810}
        y2={810}
      />
    </Svg>
  );
}

/** Temperature card with a reading, trend line and setpoint. */
export function TemperatureIllustration({width}: IllustrationProps) {
  return (
    <Svg height={(width * 400) / 530} viewBox="100 461 530 400" width={width}>
      <Rect fill={WHITE} height={359} rx={50} width={494} x={113} y={465} />
      <Text fill={GREY} fontSize={23} x={154} y={525}>
        Frozen compartment
      </Text>
      <Rect fill={GREEN} height={48} rx={24} width={127} x={446} y={491} />
      <Text
        fill={brand.ink}
        fontSize={21}
        fontWeight="bold"
        textAnchor="middle"
        x={509.5}
        y={522}>
        In range
      </Text>
      <Text fill={brand.ink} fontSize={72} fontWeight="bold" x={154} y={614}>
        −18.2°C
      </Text>
      <Rect fill="#e0ecff" height={104} rx={24} width={412} x={154} y={652} />
      <Path
        d="M154 719L207 701L259 716L311 693L364 712L416 697L469 708L521 689L566 701"
        fill="none"
        stroke={BLUE}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={7}
      />
      <Circle cx={566} cy={701} fill={BLUE} fillOpacity={0.22} r={26} />
      <Circle cx={566} cy={701} fill={BLUE} r={11} />
      <Text fill={GREY} fontSize={21} x={154} y={805}>
        Setpoint −18°C
      </Text>
      <Rect
        fill={brand.accent}
        height={67}
        rx={33.5}
        width={240}
        x={379}
        y={791}
      />
      <Text
        fill={brand.ink}
        fontSize={23}
        fontWeight="bold"
        textAnchor="middle"
        x={499}
        y={833}>
        Live location
      </Text>
    </Svg>
  );
}

const DIGITS = ['4', '8', '2', '7'];

/** Delivery OTP card with a tick. The last digit is highlighted. */
export function DeliveryIllustration({width}: IllustrationProps) {
  return (
    <Svg height={(width * 312) / 530} viewBox="100 434 530 312" width={width}>
      <Rect fill={WHITE} height={254} rx={50} width={494} x={113} y={488} />
      <Text fill={GREY} fontSize={23} fontWeight="bold" x={158} y={558}>
        Delivery OTP
      </Text>
      {DIGITS.map((digit, index) => {
        const isLast = index === DIGITS.length - 1;
        const x = 158 + index * 105;
        return (
          <G key={digit}>
            <Rect
              fill={isLast ? brand.accent : brand.background}
              height={105}
              rx={20}
              width={89}
              x={x}
              y={585}
            />
            <Text
              fill={isLast ? brand.ink : WHITE}
              fontSize={50}
              fontWeight="bold"
              textAnchor="middle"
              x={x + 44.5}
              y={655}>
              {digit}
            </Text>
          </G>
        );
      })}
      <Circle
        cx={570}
        cy={495}
        fill={GREEN}
        r={52}
        stroke={brand.accent}
        strokeWidth={9}
      />
      <Path
        d="M547 495L564 511L595 474"
        fill="none"
        stroke={WHITE}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={11}
      />
    </Svg>
  );
}
