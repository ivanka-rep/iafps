# IAFPS — Метаэвристические алгоритмы поиска кратчайшего пути в графе

Проект по предмету **IAFPS** (продолжение APA), ТУМ, гр. TI-232 F/R, 2025.

## 🚀 Live demo

Веб-демо хостится на GitHub Pages:

**https://andronik-ivan.github.io/iafps/** (URL появится после первого деплоя — поменяй `andronik-ivan` на свой GitHub username)

Демо работает полностью в браузере, без бэкенда. Включает редактор графа, анимацию работы алгоритмов, параметры через ползунки, график сходимости и multi-run статистику.



## Тема

Применение метаэвристических алгоритмов для оптимизации минимального пути в графе.

Сравнение: **ACO** (муравьиный), **GA** (генетический), **PSO** (роя частиц).
Эталон для сравнения — **Dijkstra**.

## Команда

| Участник | Модуль | Что делает |
|----------|--------|------------|
| **Andronik Ivan** | Модуль 2 — Веб-визуализация | Порт алгоритмов на JS, cytoscape.js, deployment на GitHub Pages |
| **Ascarov Denis** | Модуль 1 — Алгоритмическое ядро | Реализация ACO/GA/PSO на Python, бенчмаркинг, графики для отчёта |

**Руководитель:** asist.univ. Andrievschi-Bagrin Veronica.

## Структура репозитория

```
IAFPS/
├── README.md                            ← этот файл
├── Draft_APA_Propunere_Proiect_v2.docx  ← план проекта
├── Foaie de Titlu IAFPS.docx            ← шаблон титульного листа
├── Reguli de redacatre cu exemple.docx  ← правила оформления отчёта
│
├── algorithms-py/   ← Модуль 1: Python (Denis)
│   ├── iafps/           — пакет с алгоритмами и утилитами
│   ├── scripts/         — генерация тест-графов, запуск бенчмарков
│   └── tests/           — unit-тесты
│
├── web/             ← Модуль 2: интерактивная демо (Ivan)
│   ├── index.html
│   ├── styles.css
│   └── src/             — JS-порты алгоритмов, UI, отрисовка
│
├── shared/          ← общие данные между модулями
│   └── test_graphs.json — канонический набор тест-графов
│
└── docs/            ← финальный отчёт (Word) — будет позже
```

## Быстрый старт

### 1. Сгенерировать тест-графы (Python)

```powershell
cd algorithms-py
python -m scripts.generate_test_graphs
# создаёт ../shared/test_graphs.json
```

### 2. Запустить baseline (Dijkstra на всех графах)

```powershell
python -m scripts.run_baseline
```

### 3. Запустить веб-демо

ES-модули и `fetch` требуют HTTP-сервер. Запускай из корня **IAFPS/** (не из `web/`), чтобы фронту был доступен `shared/`:

```powershell
# из IAFPS/
python -m http.server 8000
# открой http://localhost:8000/web/
```

## Roadmap (5 недель)

| Неделя | Денис (algorithms-py) | Иван (web) |
|--------|----------------------|------------|
| **1** | ✅ Dijkstra + генератор тест-графов + бенчмарк-обёртка | ✅ Cytoscape-скелет, JS-порт Dijkstra |
| 2 | ACO на Python | JS-редактор графа, JS-порт Dijkstra с анимацией |
| 3 | GA на Python | Анимация шагов алгоритмов |
| 4 | PSO + tuning параметров | JS-порты ACO/GA/PSO с анимацией |
| 5 | Финальные бенчмарки, matplotlib-графики | Deploy на GitHub Pages, написание отчёта |

## Лицензия

Учебный проект ТУМ. Любое использование — с указанием авторов.
