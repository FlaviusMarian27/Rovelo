// Rovi, mascota asistentului: un pin de hartă prietenos, cu ochi, un zâmbet și o frunză sus.
// Desenat în SVG, cu culorile temei (merge pe light și pe dark).
// thinking = ochi închiși (când asistentul "se gândește").
import { View } from 'react-native';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

import { lightColors } from '@/constants/theme';
import { useTheme } from '@/context/theme';

// Fața rămâne la fel pe ambele teme (albă, cu ochi închiși la culoare), altfel pe dark ochii dispar.
const FACE = lightColors.onPrimary;
const INK = lightColors.text;
const CHEEK = lightColors.primarySoft;

type Props = { size?: number; thinking?: boolean };

export function Mascot({ size = 48, thinking = false }: Props) {
  const { colors } = useTheme();
  return (
    // View cu mărime fixă: în rânduri flex, SVG-ul singur se poate micșora
    <View style={{ width: size, height: size, flexShrink: 0 }}>
      <Svg width={size} height={size} viewBox="0 0 64 64">
        {/* frunza de sus */}
        <Path d="M32 9 C33 3 39 1 43 3 C41 8 37 10 32 9 Z" fill={colors.leaf} />
        {/* corpul: pin de hartă */}
        <Path
          d="M32 8 C19 8 11 17 11 28 C11 42 26 52 30.5 58 C31.3 59.1 32.7 59.1 33.5 58 C38 52 53 42 53 28 C53 17 45 8 32 8 Z"
          fill={colors.primary}
        />
        {/* fața */}
        <Circle cx={32} cy={28} r={14} fill={FACE} />
        {thinking ? (
          <>
            <Path
              d="M24.5 26 Q27 28.5 29.5 26"
              stroke={INK}
              strokeWidth={2}
              strokeLinecap="round"
              fill="none"
            />
            <Path
              d="M34.5 26 Q37 28.5 39.5 26"
              stroke={INK}
              strokeWidth={2}
              strokeLinecap="round"
              fill="none"
            />
          </>
        ) : (
          <>
            <Ellipse cx={27} cy={26} rx={2.2} ry={2.8} fill={INK} />
            <Ellipse cx={37} cy={26} rx={2.2} ry={2.8} fill={INK} />
            <Circle cx={27.8} cy={25} r={0.8} fill={FACE} />
            <Circle cx={37.8} cy={25} r={0.8} fill={FACE} />
          </>
        )}
        {/* obrajii și zâmbetul */}
        <Circle cx={22.5} cy={31} r={2} fill={CHEEK} />
        <Circle cx={41.5} cy={31} r={2} fill={CHEEK} />
        <Path
          d="M27.5 32 Q32 36 36.5 32"
          stroke={INK}
          strokeWidth={2}
          strokeLinecap="round"
          fill="none"
        />
      </Svg>
    </View>
  );
}
