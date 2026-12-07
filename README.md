# IndexPilot

IndexPilot is a reinforcement learning web app that learns which indexes to create on a MySQL table. A Q-learning agent experiments on a real 150,000 row `orders` table, receives rewards based on the query optimizer's plan cost, and settles on a small set of indexes that speeds up a fixed workload. You can then measure the real query times without and with the learned indexes.

Stack: Node.js, Express, MySQL 8, Docker Compose, and a single page vanilla JavaScript frontend.

## Run it

Requirements: Docker Desktop (or Docker Engine with the compose plugin).

```
docker compose up --build
```

Open http://localhost:3000. The first start takes about a minute because MySQL initialises and the app seeds 150,000 orders. Later starts are fast because data lives in a Docker volume.

To stop: `Ctrl+C`, then `docker compose down`. To wipe the data as well: `docker compose down -v`.

Running without Docker: start a MySQL 8 server, create a database named `indexpilot`, then run `npm install` and `DB_HOST=localhost DB_USER=root DB_PASSWORD=yourpass npm start`.

## How to use it

1. Keep the default settings and click Start training.
2. Watch the reward chart climb as the agent stops making bad moves. The first episodes are slower because each new index combination has to be built once.
3. When the run finishes, see the indexes the agent chose and the drop in plan cost.
4. Click Measure real query time to compare actual latency for the 5 workload queries with no indexes against the learned indexes.

## How the reinforcement learning works

| Part | Definition |
| --- | --- |
| State | A bitmask of which of the 7 candidate indexes currently exist (128 states) |
| Actions | Toggle one candidate index (create it if absent, drop it if present) or do nothing, 8 actions in total |
| Episode | 6 steps starting from a table with no candidate indexes |
| Cost | Sum of `EXPLAIN FORMAT=JSON` query costs for the 5 workload queries |
| Score | `cost / baseline cost + 0.01 * number of indexes` (lower is better) |
| Reward | `score(previous state) - score(new state)` |
| Policy | Epsilon-greedy, exploration decays linearly to 0.05 |
| Update | `Q(s,a) = Q(s,a) + alpha * (r + gamma * max Q(s',a') - Q(s,a))` |

The index penalty is what teaches the agent that indexes are not free: every extra index slows inserts and uses storage, so it only keeps an index if the read savings justify it. Plan costs are cached per state, so each index combination is built and costed only once.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/config` | Candidate indexes and workload queries |
| POST | `/api/runs` | Start a run with `episodes`, `alpha`, `gamma`, `epsilon` |
| GET | `/api/runs` | Last 20 runs |
| GET | `/api/runs/:id` | Run details and per-episode results |
| POST | `/api/runs/:id/benchmark` | Time the workload with and without the learned indexes |

Runs, episodes, and results are stored in MySQL tables `runs` and `episodes`. Only one run or benchmark can execute at a time.

## Project structure

```
src/server.js   Express app and REST API
src/agent.js    Environment, Q-learning loop, benchmark
src/db.js       Connection pool, schema creation, data seeding
public/         Single page frontend
Dockerfile
docker-compose.yml
```

## Limitations

- The workload is fixed and small (5 queries, 7 candidate indexes). Real systems need workload capture and a much larger action space.
- Plan cost is an estimate and can differ from real latency, which is why the benchmark button exists.
- Tabular Q-learning works here because there are only 128 states. A larger problem would need function approximation.

## Ideas to extend it

Add custom workloads, replace plan cost with measured latency in the reward, add a write-heavy workload to show the index penalty at work, or add a second agent that manages a query result cache.
