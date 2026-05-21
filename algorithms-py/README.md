# algorithms-py — Модуль 1

Python-модуль IAFPS — реализация алгоритмов для поиска кратчайшего пути в графе.

**Ответственный:** Ascarov Denis.

## Содержимое

- `iafps/graph.py` — структура данных графа, сериализация в JSON.
- `iafps/dijkstra.py` — алгоритм Дейкстры (baseline для сравнения).
- `iafps/graphs.py` — генераторы тест-графов (random, grid, geometric).
- `iafps/benchmark.py` — обёртка для замера времени и сбора метрик.
- `iafps/aco.py`, `ga.py`, `pso.py` — метаэвристики (будут добавлены).
- `scripts/generate_test_graphs.py` — создаёт `../shared/test_graphs.json`.
- `scripts/run_baseline.py` — прогон Dijkstra на всех тест-графах.
- `tests/test_dijkstra.py` — unit-тесты.

## Использование

Запускать из этой папки (`algorithms-py/`):

```powershell
# Генерация тест-графов
python -m scripts.generate_test_graphs

# Прогон baseline (Dijkstra) на всех графах
python -m scripts.run_baseline

# Тесты
python -m tests.test_dijkstra
# либо pytest, если установлен:
pytest tests/
```

## Зависимости

Только стандартная библиотека Python (3.11+). Дополнительные пакеты (`matplotlib` для графиков отчёта, `numpy` для ускорения метаэвристик) будут добавлены позже — см. `requirements.txt`.
