# IndexPilot

IndexPilot is an automated database tuning web app that uses a tabular Q-learning agent to find optimal indexes for a live MySQL 8 workload. Instead of manually guessing which columns to index, the agent explores index combinations across a 150,000-row `orders` table—balancing query plan cost reductions against index maintenance overhead—and automatically benchmarks real execution latency once training completes.

**Tech Stack:** Node.js, Express, MySQL 8, Docker Compose, Vanilla JS & HTML5 Canvas.

## Quick Start

### Using Docker (Recommended)
```bash
docker compose up --build
```
Open **http://localhost:3000**. Initial startup takes ~1 minute while MySQL initializes and seeds 150k rows (subsequent starts are instant via persistent volumes).

* **Stop:** `Ctrl+C` then `docker compose down`
* **Reset data:** `docker compose down -v`

### Local Setup (Without Docker)
1. Start a local MySQL 8 instance and create a database named `indexpilot`.
2. Install dependencies and run the server:
```bash
npm install
DB_HOST=localhost DB_USER=root DB_PASSWORD=yourpass npm start
```

## Workflow & RL Design

1. **Configure & Train:** Adjust hyperparameters (`episodes`, `alpha`, `gamma`, `epsilon`) and click **Start training**.
2. **Explore & Learn:** Each episode runs 6 steps starting from zero candidate indexes. The agent toggles among 7 candidate indexes (128 possible states) using an epsilon-greedy policy (decaying linearly to `0.05`).
3. **Reward Function:** Evaluates `EXPLAIN FORMAT=JSON` plan costs across 5 target queries while applying a `0.01` penalty per active index (`cost / baseline_cost + 0.01 * index_count`) so the agent drops redundant indexes.
4. **Auto-Benchmark:** Once training finishes, IndexPilot automatically runs each workload query 5 times with and without the chosen indexes to display real latency improvements.

## API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/config` | Fetch candidate indexes and workload queries |
| `POST` | `/api/runs` | Launch a new training run |
| `GET` | `/api/runs` | List the 20 most recent runs |
| `GET` | `/api/runs/:id` | Retrieve episode history and metrics for a run |
| `POST` | `/api/runs/:id/benchmark` | Measure real query latency before and after indexing |

## Project Layout

```text
├── src/
│   ├── server.js        # Express server & REST endpoints
│   ├── agent.js         # Q-learning environment, training loop & benchmarker
│   └── db.js            # MySQL connection pool, schema & 150k row seeder
├── public/              # Single-page dashboard UI
├── Dockerfile
└── docker-compose.yml
```