# Партия: вторые рисунки предметов для «похожее, но не такое же» (5 файлов)

Скилл `asset-pipeline`. Решение владельца №206 (2026-11-19). Цель — `match-similar-3` в
`talentia-mobile/src/content/aba/match-level1.ts`: сверху показан **второй рисунок** предмета, в поле — его первый
рисунок из партии `aba-match-stimuli.md`. Стимулы уже записаны в `src/content/aba/stimuli.ts`, в реестре
`ABA_OBJECT_ART` у них `null` — **пока файлов нет, цель закрыта** и в занятие не попадает.

**Инструмент и стиль — как у первой партии:** Higgsfield, Recraft V4.1 `vector`, только SVG, квадрат, прозрачный фон
(`docs/assets/higgsfield-2026-11-06.md`, раздел 3). Растр на экране пробы запрещён.

## Что должно отличаться

Требование методиста: **другой экземпляр того же предмета — другой цвет и другая форма деталей, тот же стиль, ракурс
и размер; с первого взгляда тот же предмет.**

Обязательное правило цвета одно (методист, рецензия 2026-11-19): **цвет второго рисунка не совпадает с цветом первого
рисунка того же предмета** — по цвету ответ не находится. С соседями цвет совпадать может, и это полезно: красная
машина-образец рядом с красной шапкой в поле учит выбирать по предмету, а не по цвету.

Вопрос «нужны ли варианты разного цвета» записан специалисту (`docs/aba-center/meeting-questions.md`, «К личной
встрече»). На приёмке сверить ракурс с первым рисунком того же предмета.

## Общий хвост к каждому промпту

```
single object, centered, flat vector cut-out style, thick uniform dark brown outline #2A1A12,
flat fills with two or three hard-edged tone steps, no gradients, no texture, no shadow, no background,
no text, children's picture-book applique look, palette: #3FC08A #2FA24E #0E8FBF #D93A1E #5A34C4 #9671DB #E36A93 #FFE6C7 #FFFFFF
```

Не жёлтый и не оранжевый целиком (жетон), не фиолетовая заливка на весь предмет (награды). Предмет узнаётся силуэтом
в чёрной заливке на 24 px. Размер предмета в кадре — как у первого рисунка.

## Файлы

| id файла | Первый рисунок | Промпт второго рисунка (перед общим хвостом) | Статус |
|---|---|---|---|
| `aba-obj-car-b.svg` | машинка, синяя, вид сбоку | a small chunky toy car, one solid red body #D93A1E in a single piece from bumper to bumper, rounded cabin on top as part of the same red body, one large cream window, two big dark wheels with cream hubcaps, no other colours, no separate roof arc, very thick outline of the same weight as a bold sticker, object fills most of the frame, side view — палитра `#D93A1E #FFE6C7 #2A1A12` | **принято 2026-11-20** (вторая попытка; ждёт открытия цели) |
| `aba-obj-book-b.svg` | книга, зелёная, стоит обложкой к зрителю | a closed thick book standing upright, front cover facing the viewer, plain blue cover #0E8FBF in one flat colour, spine in the same blue, cream page edge visible along the right side, one thin pink ribbon bookmark hanging out at the bottom, no other colours, slight three-quarter view — палитра `#0E8FBF #FFE6C7 #E36A93 #2A1A12` | **принято 2026-11-20** с оговоркой: самый слабый силуэт партии, блок страниц тонкий — если что-то переделывать, её первой |
| `aba-obj-hat-b.svg` | шапка вязаная, красная с белой полосой и помпоном | a knitted winter hat with a pompom, blue #0E8FBF with two cream stripes and a folded cream cuff, front view | **принято 2026-11-20** (ждёт партии) |
| `aba-obj-cup-b.svg` | чашка, белая с синим | a tall straight-sided mug, red #D93A1E with one wide cream band around the middle, cream rim at the open top, one plain squarish C-shaped handle on the right in the same red made of a single piece, no other colours, object keeps a clear margin inside the frame, side view — палитра `#D93A1E #FFE6C7 #2A1A12` | **принято 2026-11-20** с оговоркой: прямой цилиндр ближе всех к ведёрку — сверить с наградой «шарик с ведёрком» в размере плитки |
| `aba-obj-chair-b.svg` | стул, кремовый с красным сиденьем | a simple wooden chair, green #2FA24E, back made of three vertical slats, cream seat, three-quarter view | **принято 2026-11-20** с оговоркой: развёрнут зеркально к первому стулу — спросить методиста, отзеркалить ли (ждёт партии) |

Где какой рисунок встретится: машина, книга, шапка — в обучении; чашка и стул — только в пробах переноса.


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

**Все пять вторых рисунков приняты** и лежат в `higgsfield-clean-6` (машина, книга, чашка) и `higgsfield-clean-5`
(шапка, стул). **В проект не подключены намеренно:** как только все пять встанут в реестр, цель «похожее» откроется, а
до этого нужно (`ABA.md`, «Длина и разнообразие занятия»): поправить порядок в карточке «Где мы сейчас», решить
с методистом, зеркалить ли стул, переписать тесты «цель закрыта» (`abaSimilarClosed.test.ts`).

## Что сделать владельцу

1. Сгенерировать пять SVG по промптам; имена файлов — как в таблице.
2. Положить в `talentia-mobile/scripts/input/` и написать в чат «рисунки для похожего готовы».

## Приёмка (делает ассистент, когда файлы придут)

1. `npm run assets:check -- scripts/input` — размер, `viewBox`, нет текста, растра и градиентов, цвета из палитры.
2. Глазами: второй рисунок рядом с первым — тот же предмет с первого взгляда, но не «тот же рисунок, перекрашенный»;
   контур и размер как у первой партии; силуэт на 24 px.
3. Файлы — в `talentia-mobile/assets/images/aba/stimuli/`; в `src/assets/registry.ts` заменить `null` на импорты.
4. `npm test -- src/assets src/content src/domain/__tests__/abaSimilarMatch.test.ts`; тест «в реестре вторых рисунков
   ещё нет — цель не допущена» обновить: цель открывается.
5. С открытой целью разобрать два сценария лестницы (`ABA.md`, «Длина и разнообразие занятия», «Не проверено»).
6. Статус в таблице — «принято», один коммит: ассеты, реестр, документ партии.
