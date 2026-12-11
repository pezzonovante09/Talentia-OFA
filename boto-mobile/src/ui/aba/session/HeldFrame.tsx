/**
 * Кадр паузы взрослого (владелец 2026-12-08: «кнопка паузы, чтоб не было обратного отсчёта»). Спокойный фон, строка
 * взрослому и «Продолжить» удержанием — как выход, чтобы ребёнок не начал занятие сам, пока взрослого нет. Ни таймера,
 * ни кольца, ни счёта минут, ни Boto и звука (как кадр ухода); выход — на месте, общим слоем экрана.
 */
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { typography } from '../../../design/tokens';
import { AbaText } from '../AbaText';
import { HoldButton, useAbaColors } from '../parts';

export function HeldFrame({ onResume }: { onResume: () => void }) {
  const { t } = useTranslation();
  const c = useAbaColors();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 24 }} testID="aba-held">
      <AbaText type={typography.subtitle} color={c.ink} max={1.2} style={{ textAlign: 'center' }} testID="aba-held-title">
        {t('abaSession.held.title')}
      </AbaText>
      <HoldButton onDone={onResume} label={t('abaSession.held.resume')} hintLabel={t('abaSession.held.resumeHint')} glyph="play" testID="aba-resume" />
      <AbaText type={typography.body} color={c.ink} max={1.2} style={{ textAlign: 'center' }}>
        {t('abaSession.held.resumeHint')}
      </AbaText>
      {/* пауза — когда отходит взрослый; протест ребёнка — «Отказ» с карточкой «перерыв» (методист 2026-12-08, п. 4) */}
      <AbaText testID="aba-held-refusal" type={typography.body} color={c.ink} max={1.2} style={{ textAlign: 'center' }}>
        {t('abaSession.held.refusalHint')}
      </AbaText>
    </View>
  );
}
