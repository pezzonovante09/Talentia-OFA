# Партия: рисунки для задания «Покажи» — первый набор (6 файлов)

Скилл `asset-pipeline`. Источник — тест владельца на телефоне 2026-12-02 («задания однотипные»). Владелец выбрал новый
вид «Покажи», решения агента-методиста от 2026-12-03 (№205). На каждое слово нужно **3 разных рисунка**: 2 обучающих
(`minDistinctExemplars: 2`) и 1 для проверки переноса. Повторять изображения в пуле нельзя (`poolErrors`,
`src/domain/abaIdentifySet.ts`). Сейчас у каждого слова один рисунок, поэтому нужно **по 2 новых на слово**. Пока
рисунков нет, цель «Покажи» закрыта.

Первый набор: **машина, ложка, дом**. Из пула исключены вторые рисунки `-b` («похожее»), поэтому `aba-obj-car-b` здесь
не используется: у машины два новых рисунка `-c` и `-d`.

**Инструмент и стиль — как у прошлых партий:** Higgsfield, Recraft V4.1 `vector`, только SVG, квадрат, прозрачный фон
(`docs/assets/higgsfield-2026-11-06.md`, раздел 3). Растр на экране пробы запрещён.

## Что должно отличаться

- Каждый рисунок — тот же предмет, его узнают с первого взгляда, но он нарисован по-другому: другой цвет и форма
  деталей. Стиль, ракурс и размер в кадре — как у первого рисунка.
- **Цвет не повторяет** ни первый рисунок того же предмета, ни другой новый рисунок этого предмета. Иначе ребёнок найдёт
  ответ по цвету, а не по слову.
- Не жёлтый и не оранжевый целиком (это жетон), без фиолетовой заливки на весь предмет (это награды).
- Предмет узнаётся по силуэту, залитому чёрным, на 24 px.

## Хвост к каждому промпту

Палитру подставить из строки предмета:

```
single object, centered, flat vector cut-out style, very thick uniform dark brown outline #2A1A12 of the same weight
as a bold sticker, flat fills with two or three hard-edged tone steps, no gradients, no texture, no shadow,
no background, no text, children's picture-book applique look, object fills most of the frame with a clear margin,
palette: <цвета предмета>
```

## Файлы

| id файла | Уже есть | Промпт (перед хвостом) | Палитра | Статус |
|---|---|---|---|---|
| `aba-obj-car-c.svg` | машинка синяя (`car`), красная (`car-b`, не в пуле) | a small rounded toy hatchback car, green body #2FA24E in one piece, short rounded rear, two cream windows, two big dark wheels with cream hubcaps, side view facing right | `#2FA24E #FFE6C7 #2A1A12` | ждём |
| `aba-obj-car-d.svg` | — | a small toy pickup car, pink body #E36A93, square cabin with one cream window at the front, open flat cargo bed at the back, two big dark wheels with cream hubcaps, side view facing right | `#E36A93 #FFE6C7 #2A1A12` | ждём |
| `aba-obj-spoon-b.svg` | ложка светло-серая по диагонали (`spoon`) | a single children's plastic spoon, blue #0E8FBF, wide round bowl and a short thick handle with a rounded end, diagonal from bottom left to top right | `#0E8FBF #FFFFFF #2A1A12` | ждём |
| `aba-obj-spoon-c.svg` | — | a single wooden spoon, warm brown wood #A8673A with a lighter cream tone step, deep oval bowl and a long straight handle, diagonal from bottom left to top right | `#A8673A #FFE6C7 #2A1A12` | ждём |
| `aba-obj-house-b.svg` | домик с красной крышей (`house`) | a small tall narrow house, cream walls #FFE6C7, steep green roof #2FA24E, one round window at the top and one door at the bottom, front view | `#FFE6C7 #2FA24E #2A1A12` | ждём |
| `aba-obj-house-c.svg` | — | a small wide low house, white walls, flat-sloped blue roof #0E8FBF with a small chimney, one door in the middle and a square window on each side, front view | `#FFFFFF #0E8FBF #2A1A12` | ждём |

**Где какой рисунок встретится.** Первый рисунок предмета и `-c` (у ложки и дома — `-b`) — в обучении. Последний —
в пробе переноса (`car-d`, `spoon-c`, `house-c`). Состав по цели окончательно задаёт методист при подключении.

## Что сделать владельцу

1. Сгенерировать шесть SVG по промптам. Имена файлов — как в таблице.
2. Положить их в `talentia-mobile/scripts/input/` и написать мне. Я приму их через `npm run assets:check`, `design-lead`
   сверит вид с первыми рисунками, затем запишу их в реестр и открою цель «Покажи».
