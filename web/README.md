# web — Модуль 2

Веб-демо IAFPS — интерактивная визуализация работы алгоритмов кратчайшего пути.

**Ответственный:** Andronik Ivan.

## Стек

- Vanilla **JavaScript** (ES modules) — без бандлеров.
- [cytoscape.js](https://js.cytoscape.org/) — рендеринг и интерактив графов.
- Подгружается с CDN, никаких `npm install`.

## Запуск локально

ES-модули и `fetch('../shared/...')` требуют HTTP-сервера. Запускай сервер **из корня IAFPS/** (не из этой папки), чтобы фронту был доступен `shared/test_graphs.json`:

```powershell
# из IAFPS/
python -m http.server 8000
# открой http://localhost:8000/web/
```

Если открыть `index.html` напрямую (file://), `fetch` упадёт — это ограничение браузера.

## Перед запуском

Файл `../shared/test_graphs.json` должен существовать. Если его нет — сгенерируй:

```powershell
cd algorithms-py
python -m scripts.generate_test_graphs
```

## Структура

```
web/
├── index.html
├── styles.css
└── src/
    ├── main.js               — точка входа, обработчики UI
    ├── graph-loader.js       — загрузка ../shared/test_graphs.json
    ├── graph-view.js         — отрисовка графа через cytoscape.js
    └── algorithms/
        └── dijkstra.js       — JS-порт Dijkstra (baseline)
```

## Roadmap модуля 2

- ✅ **Неделя 1:** cytoscape-скелет, JS-порт Dijkstra, базовый UI.
- **Неделя 2:** редактор графа (добавить/удалить вершины и рёбра), кросс-валидация с Python (одинаковые пути для одинаковых seed-ов).
- **Неделя 3:** анимация шагов Dijkstra.
- **Неделя 4:** JS-порты ACO/GA/PSO с анимацией (феромоны, эволюция популяции, движение частиц).
- **Неделя 5:** панель сравнения, deploy на GitHub Pages.
