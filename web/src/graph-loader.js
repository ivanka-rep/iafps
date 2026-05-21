// Loads the shared test-graph collection produced by the Python module.
// The server must be started from the IAFPS/ root so that ../shared/ is reachable.

const GRAPHS_URL = "../shared/test_graphs.json";

export async function loadGraphs() {
    const resp = await fetch(GRAPHS_URL);
    if (!resp.ok) {
        throw new Error(
            `Не удалось загрузить ${GRAPHS_URL} (HTTP ${resp.status}). ` +
            `Запусти HTTP-сервер из корня IAFPS/: python -m http.server 8000, ` +
            `затем открой http://localhost:8000/web/`
        );
    }
    const data = await resp.json();
    if (!data.graphs || !Array.isArray(data.graphs)) {
        throw new Error("Неверный формат test_graphs.json: ожидается поле 'graphs'");
    }
    return data.graphs;
}
