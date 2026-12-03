# Партия: пять новых предметов для решения 41 и рука для подсказки (6 файлов)

Скилл `asset-pipeline`. Генерирует владелец (Higgsfield, Recraft V4.1 `vector`, только SVG, квадрат, прозрачный фон —
`docs/assets/higgsfield-2026-11-06.md`, раздел 3). Файлы — в `talentia-mobile/scripts/input/`.

## 1. Пять новых предметов (решение методиста 41)

Зачем: «понял правило» в «найди такую же» проверяется на **трёх новых наборах картинок**, каждый верно с первого
показа без подсказки (`ABA.md`, решение 41, «Не сделано»). Нужны предметы, которых не было ни в одном обучении и
переносе лестницы.

Из семи кандидатов методиста взяты пять: **часы, ботинок, лампа, кровать, очки**. Карандаш и зубная щётка отложены —
у них такой же вытянутый наклонный силуэт, как у ложки и друг у друга, в одном поле их было бы не различить.

**Общий хвост к каждому промпту** (как у первой партии, `aba-match-stimuli.md`):

```
single object, centered, flat vector cut-out style, thick uniform dark brown outline #2A1A12,
flat fills with two or three hard-edged tone steps, no gradients, no texture, no shadow, no background,
no text, children's picture-book applique look, palette: #3FC08A #2FA24E #0E8FBF #D93A1E #5A34C4 #9671DB #E36A93 #FFE6C7 #FFFFFF
```

Ракурс назван в самом промпте каждого предмета, поэтому «three-quarter view» из общего хвоста убран.

Не жёлтый и не оранжевый целиком (жетон), не фиолетовая заливка на весь предмет (награды). Предмет узнаётся силуэтом
в чёрной заливке на 24 px. Цвета разведены так, чтобы в одном поле из трёх не оказалось двух предметов одного цвета.

| id файла | Что | Промпт (перед общим хвостом) | Статус |
|---|---|---|---|
| `aba-obj-clock.svg` | часы настенные | a round wall clock, thick blue rim #0E8FBF, plain cream face in one flat colour with nothing on it except the hands, two thin straight dark brown hands of different length joined at the centre, short hand pointing up-left and long hand pointing up-right, no numbers, no marks, no coloured segments, whole clock inside the frame with a margin, front view — палитра `#0E8FBF #FFE6C7 #2A1A12` | **принято 2026-11-20, в реестре**; оговорка: круг с кремовой серединой — сверить с жёлтым жетоном, прежде чем ставить в цель |
| `aba-obj-boot.svg` | ботинок | a child's ankle boot, whole upper in one flat red #D93A1E, thick cream sole, cream laces, no other colours, no patches, no coloured panels, very thick outline, side view — палитра `#D93A1E #FFE6C7 #2A1A12` | **принято 2026-11-20, в реестре** |
| `aba-obj-lamp.svg` | лампа настольная | a table lamp, wide green lampshade #2FA24E, short thick straight stand filled with cream, wide solid round base filled with cream, stand as thick as a finger and never thinner than the outline, switched off, no light rays, no bent arm, very thick outline, side view — палитра `#2FA24E #FFE6C7 #2A1A12` | **принято 2026-11-20, в реестре** (третья попытка, `higgsfield-raw-7`, карта `higgsfield-map-2026-11-20-b.json`); пара «не вместе» с грибом и зонтом не нужна; замечания: подвеска цепочки похожа на каплю, у лампы и гриба одинаковая кремовая ножка — ставить ли рядом в первых пробах, решает методист. Промпт третьей попытки: `a table lamp, green lampshade #2FA24E shaped as a wide trapezoid with straight slanted sides and a flat top, not a dome, short thick straight stand filled with cream, wide solid round base filled with cream, a short pull chain hanging under the shade, switched off, no light bulb, no light rays, very thick outline, side view` — палитра `#2FA24E #FFE6C7 #2A1A12` |
| `aba-obj-bed.svg` | кровать | a small child's bed, one plain pink blanket #E36A93 in a single flat colour, one white pillow, cream frame with a tall rounded headboard, short legs, no stripes, no layers under the blanket, very thick outline, three-quarter view — палитра `#E36A93 #FFE6C7 #FFFFFF #2A1A12` | **принято 2026-11-20, в реестре** |
| `aba-obj-glasses.svg` | очки | a pair of glasses, thick mint-green frame #3FC08A, white lenses, front view | **принято 2026-11-20, в реестре**; оговорка: мелкие цветные вставки на дужках |

Цифр на часах нет — на картинке не должно быть знаков. Лампа выключена и без лучей: лучи читались бы как жёлтое.

**Когда файлы придут:** приёмка `npm run assets:check -- scripts/input`; файлы — в
`talentia-mobile/assets/images/aba/stimuli/`; стимулы — в `src/content/aba/stimuli.ts` и `ABA_OBJECT_ART`
(`src/assets/registry.ts`); само правило «три новых набора» в домене ещё не написано — его делает
`aba-pedagogy-specialist` (`ABA.md`, решение 41).


## Приёмка первой попытки — 2026-11-20

Файлы — `talentia-mobile/scripts/input/higgsfield-raw-5` (как пришли) и `higgsfield-clean-5` (после чистки), карта —
`higgsfield-map-2026-11-19.json`. Вид смотрел `design-lead`. В проект и реестр рисунки пойдут одной партией, когда
будут приняты все.

**Общая причина переделок:** в хвосте промпта перечислена вся палитра из 9 цветов, и модель раскрашивает предмет
цветными вставками. В повторных промптах палитра хвоста заменена на 2–3 цвета самого предмета, и добавлено «very thick
outline» — у части рисунков контур вышел заметно тоньше принятой партии.

**Хвост для повторных промптов** (палитру подставить из строки предмета):

```
single object, centered, flat vector cut-out style, thick uniform dark brown outline #2A1A12,
flat fills with two or three hard-edged tone steps, no gradients, no texture, no shadow, no background,
no text, children's picture-book applique look, palette: <цвета предмета>
```


## Приёмка второй попытки — 2026-11-20

Файлы — `talentia-mobile/scripts/input/higgsfield-raw-6` и `higgsfield-clean-6`, карта —
`higgsfield-map-2026-11-20.json`. Все восемь прошли `npm run assets:check`; вид принял `design-lead`.
Скрипт чистки дополнен: «перевёрнутый» рисунок (тёмный прямоугольник во весь кадр и белое поле вокруг предмета — так
пришла машина) приводится к прозрачному фону автоматически.

Часы, ботинок, кровать и очки подключены: файлы в `talentia-mobile/assets/images/aba/stimuli/`, стимулы в
`src/content/aba/stimuli.ts`, реестр `ABA_OBJECT_ART`. В цели они пока не входят — правило «три новых набора»
(решение методиста 41) в домене не написано. Лампа принята третьей попыткой и тоже подключена — все пять предметов в проекте.

## 2. Рука для подсказки на шаге «коснись картинки»

Спецификация — `design-lead`, `docs/design/aba-touch-screen-review-2026-11-19.md`. До 2026-11-26 вместо руки была заглушка:
полупрозрачный тёмный круг, который похож на ячейку доски жетонов и плохо виден на тёмных картинках.

| id файла | Куда | Статус |
|---|---|---|
| `aba-hand-point.svg` | `talentia-mobile/assets/images/aba/`, реестр `ABA_HAND_POINT` | **принято 2026-11-20** (вторая попытка), **подключена 2026-11-26** — см. ниже |

**Что нарисовано:** кисть с тыльной стороны, указательный палец вытянут вверх-влево под ~30° к вертикали, остальные
пальцы собраны, запястье обрезано в правом нижнем углу; без рукава и руки. **Цвета кожи нет:** одна белая заливка и
тёмно-коричневый контур — так не возникает вопроса этничности и на экране пробы остаются три цвета интерфейса.
Правая рука; левую приложение получает зеркалом.

**Промпт целиком** (общий хвост предметов сюда не добавлять):

```
a single simple chunky cartoon hand seen from the back, index finger extended straight, short and plump with a round
tip, pointing to the upper left at about 30 degrees from vertical, the other three fingers merged into one smooth
rounded fist shape with at most two short inner lines, small rounded thumb bump tucked against the side, wrist cut off
straight at the lower right corner, no cuff, no sleeve, no arm, no fingernail, no knuckles, no wrinkles, no shading,
no face, fingertip in the upper left part of the frame, single object, flat vector cut-out style, very thick uniform
dark brown outline #2A1A12 of the same weight as a bold sticker outline, the same outline colour for the inner lines,
ONE flat fill colour only: pure white #FFFFFF, no skin tone, no grey, no second colour, no gradients, no texture,
no shadow, no background, no text, children's picture-book applique look, square format, palette: #2A1A12 #FFFFFF
```

**Первая попытка (2026-11-20) не принята:** тонкая линия, суставы, ноготь, серые тени, манжета у запястья, наклон
около 45° вместо 30°. «Мультяшная и добрая» — это толстый контур как у шапки и стула, короткий пухлый палец с круглым
кончиком, остальные пальцы одним гладким кулаком; без лица и персонажа. Слова «варежка» в промпте нет намеренно:
в картинках заданий есть варежка. Критерий приёмки: виден отдельный указательный палец, бугорок большого и хотя бы
одна линия между согнутыми пальцами.

**Вторая попытка (2026-11-20) принята** — толстый контур, белая заливка, жест читается. Лежит в
`higgsfield-clean-6/aba-hand-point.svg`: чищена как двухцветная картинка (белая заливка и тёмный контур), а не как
одноцветный значок — у значка нутро прозрачное, и сквозь руку была бы видна картинка задания. Поэтому место в проекте —
`assets/images/aba/`, а не `assets/icons/`. **Подключена 2026-11-26** (`TouchModel` в
`SampleTouchField.tsx`, токены `abaSampleTouch.hand` и `model`): палец в файле наклонён на 58° от вертикали (измерено),
подушечка — (0,19; 0,19) кадра; доворот 15°, сторона 0,8 плиты, подушечка в центре плиты — выбор `child-ux-specialist`
(28° закрывает тонкие предметы целиком). Два нажатия с остановкой 250 мс, ~1,7 с; в спокойном режиме — один показ 900 мс.
На телефоне не проверено: касание сквозь руку, запястье под плитой, тонкие предметы на плите 88.

**Когда файл придёт:** приёмка `npm run assets:check -- scripts/input`; заливку перевести в `currentColor`; измерить
точку подушечки пальца (ожидается около 0.28 × 0.14 стороны кадра) — она пойдёт в токен; размер на экране —
0.8 стороны плиты образца; движение и вид в спокойном режиме — по рецензии `design-lead` после ответов
`child-ux-specialist` и методиста.
