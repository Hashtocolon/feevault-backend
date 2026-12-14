import React from 'react';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';

const BLUE = '#0030a8';
const WHITE = '#fff';

/** Zoopp driver logo, drawn as SVG. */
export function ZooppLogo({width = 280}: {width?: number}) {
  return (
    <Svg
      accessibilityLabel="Zoopp"
      accessibilityRole="image"
      height={(width * 980) / 1300}
      viewBox="150 25 1300 980"
      width={width}>
      <Defs>
        <LinearGradient
          id="swooshTop"
          x1="1250"
          y1="60"
          x2="1310"
          y2="385"
          gradientUnits="userSpaceOnUse">
          <Stop offset="0.2" stopColor="#00ff55" />
          <Stop offset="1" stopColor="#00ffff" />
        </LinearGradient>
        <LinearGradient
          id="swooshBottom"
          x1="230"
          y1="520"
          x2="480"
          y2="700"
          gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#00ff55" />
          <Stop offset="1" stopColor="#00ffff" />
        </LinearGradient>
        <LinearGradient
          id="bars"
          x1="200"
          y1="310"
          x2="634"
          y2="310"
          gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#00ff55" />
          <Stop offset="1" stopColor="#00ffff" />
        </LinearGradient>
      </Defs>
      <Path
        fill="url(#swooshTop)"
        d="M835 150C960 75 1110 35 1235 37C1370 40 1443 105 1442 185C1440 255 1385 320 1305 385C1330 335 1350 285 1349 225C1347 140 1290 92 1170 91C1060 91 950 115 835 150Z"
      />
      <Path
        fill="url(#swooshBottom)"
        d="M440 438C310 485 200 565 200 628C202 685 275 708 375 706C520 702 660 670 795 620C690 642 590 655 490 656C370 655 300 625 300 570C302 525 360 480 440 438Z"
      />
      <Path
        fill={BLUE}
        d="M500 161H1075C1103 163 1104 188 1092 208C1083 224 1072 235 1060 243C1150 237 1200 250 1235 290L1322 400C1333 418 1335 432 1335 460V530C1333 553 1318 566 1290 568H1262V583H1335C1390 586 1390 610 1335 613H1235C1200 645 1140 645 1110 613H912C880 645 820 645 788 607H395C358 606 352 570 380 550L838 268L560 275C548 275 540 268 541 258V219H440C426 217 432 204 440 196C456 178 474 162 500 161Z"
      />
      <Path
        fill={WHITE}
        d="M500 174H1072C1090 175 1091 188 1082 203C1072 220 1058 233 1040 245L645 497H1055L1030 285C1030 264 1041 255 1062 254C1150 250 1190 262 1225 300L1311 407C1320 420 1322 435 1322 460V528C1320 545 1308 554 1288 555H912L795 594H395C373 593 370 573 388 560L858 262L560 263C572 240 566 211 535 210H446C462 190 478 175 500 174Z"
      />
      <Path fill={WHITE} d="M915 588H1340C1375 591 1375 604 1340 607H915Z" />
      <Path
        fill={BLUE}
        d="M1094 285C1165 283 1200 318 1250 377C1253 381 1251 382 1247 381L1104 361C1099 360 1097 357 1096 351L1088 292C1088 287 1090 285 1094 285Z"
      />
      <Path
        fill="none"
        stroke={WHITE}
        strokeWidth="14"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M946 412L946 336M923 346L946 368L969 346M946 412L1011.8 374M991.7 359.1L984.1 390L1014.7 398.9M946 412L1011.8 450M1014.7 425.1L984.1 434L991.7 464.9M946 412L946 488M969 478L946 456L923 478M946 412L880.2 450M900.3 464.9L907.9 434L877.3 425.1M946 412L880.2 374M877.3 398.9L907.9 390L900.3 359.1"
      />
      <Circle cx="850" cy="565" r="75" fill={BLUE} />
      <Circle cx="850" cy="571" r="53" fill={WHITE} />
      <Circle cx="850" cy="571" r="27" fill={BLUE} />
      <Circle cx="1173" cy="545" r="88" fill={BLUE} />
      <Circle cx="1173" cy="544" r="63" fill={WHITE} />
      <Circle cx="1173" cy="544" r="36" fill={BLUE} />
      <Rect
        x="313"
        y="223"
        width="227"
        height="49"
        rx="24.5"
        fill="url(#bars)"
      />
      <Rect x="199" y="289" width="435" height="50" rx="25" fill="url(#bars)" />
      <Rect
        x="278"
        y="356"
        width="253"
        height="49"
        rx="24.5"
        fill="url(#bars)"
      />
      <Path
        fill="none"
        stroke={BLUE}
        strokeWidth="74"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M217 757H378L195 891H376"
      />
      <Path
        fill={BLUE}
        fillRule="evenodd"
        d="M399 828A131 109 0 1 0 661 828A131 109 0 1 0 399 828ZM484 825A46 41 0 1 0 576 825A46 41 0 1 0 484 825Z"
      />
      <Path
        fill={BLUE}
        fillRule="evenodd"
        d="M652 828A131 109 0 1 0 914 828A131 109 0 1 0 652 828ZM737 825A46 41 0 1 0 829 825A46 41 0 1 0 737 825Z"
      />
      <Path
        fill={BLUE}
        fillRule="evenodd"
        d="M935 825A113 109 0 1 0 1161 825A113 109 0 1 0 935 825ZM996 825A44 41 0 1 0 1084 825A44 41 0 1 0 996 825Z"
      />
      <Path
        fill={BLUE}
        fillRule="evenodd"
        d="M1172 825A113 109 0 1 0 1398 825A113 109 0 1 0 1172 825ZM1237 825A43 41 0 1 0 1323 825A43 41 0 1 0 1237 825Z"
      />
      <Path
        fill={BLUE}
        stroke={BLUE}
        strokeWidth="24"
        strokeLinejoin="round"
        d="M941 742Q943 733 953 733H985Q995 734 994 744L966 957Q961 982 929 982Q901 980 904 956ZM1184 742Q1186 733 1196 733H1228Q1238 734 1237 744L1209 957Q1204 982 1172 982Q1144 980 1147 956Z"
      />
      <Path
        fill="none"
        stroke={WHITE}
        strokeWidth="50"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M217 757H378L195 891H376"
      />
      <Path
        fill={WHITE}
        fillRule="evenodd"
        d="M411 828A119 97 0 1 0 649 828A119 97 0 1 0 411 828ZM472 825A58 53 0 1 0 588 825A58 53 0 1 0 472 825Z"
      />
      <Path
        fill={WHITE}
        fillRule="evenodd"
        d="M664 828A119 97 0 1 0 902 828A119 97 0 1 0 664 828ZM725 825A58 53 0 1 0 841 825A58 53 0 1 0 725 825Z"
      />
      <Path
        fill={WHITE}
        fillRule="evenodd"
        d="M947 825A101 97 0 1 0 1149 825A101 97 0 1 0 947 825ZM984 825A56 53 0 1 0 1096 825A56 53 0 1 0 984 825Z"
      />
      <Path
        fill={WHITE}
        fillRule="evenodd"
        d="M1184 825A101 97 0 1 0 1386 825A101 97 0 1 0 1184 825ZM1225 825A55 53 0 1 0 1335 825A55 53 0 1 0 1225 825Z"
      />
      <Path
        fill={WHITE}
        d="M941 742Q943 733 953 733H985Q995 734 994 744L966 957Q961 982 929 982Q901 980 904 956ZM1184 742Q1186 733 1196 733H1228Q1238 734 1237 744L1209 957Q1204 982 1172 982Q1144 980 1147 956Z"
      />
    </Svg>
  );
}
