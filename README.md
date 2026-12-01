# Vistula Task Manager – Extended

Task manager with categories, built with plain HTML, CSS and JavaScript, hosted on GitHub Pages, with data stored in Supabase (PostgreSQL) and accessed through the Supabase REST API. No backend server and no build step.

| | |
|---|---|
| **Student ID** | `74026` |
| **Live application** | https://okavsar9-boop.github.io/vistula-task-manager-extended/ |
| **info.json** | https://okavsar9-boop.github.io/vistula-task-manager-extended/info.json |
| **Statistics page** | https://okavsar9-boop.github.io/vistula-task-manager-extended/statistics.html |

## Features

- Create, edit, delete tasks and mark them completed / incomplete (data persists in Supabase)
- Create, rename and delete categories; assign a category to a task and change it later
- Category name shown next to every task
- Filter by category and by completion status, combined (e.g. *incomplete tasks in University*)
- Filtering is done **by the database** through REST query parameters, not in JavaScript
- Incomplete tasks are listed first, completed tasks below
- Link to the statistics page

## Project structure

```
index.html          application page
css/styles.css      styling
js/api.js           all Supabase REST calls (plain fetch)
js/app.js           UI logic and rendering
config.json         public Supabase configuration (URL + anon key)
info.json           application information
database.sql        tables, relationship, RLS policies, sample data
statistics.html     statistics page (added by the team partner via Pull Request)
```

## Database structure

Defined in [`database.sql`](database.sql).

**categories**

| Column | Type | Notes |
|---|---|---|
| `id` | `bigint` | primary key, generated automatically |
| `name` | `text` | required, unique (case-insensitive) |

**tasks**

| Column | Type | Notes |
|---|---|---|
| `id` | `bigint` | primary key, generated automatically |
| `title` | `text` | required |
| `description` | `text` | optional |
| `completed` | `boolean` | default `false` |
| `category_id` | `bigint` | **foreign key** → `categories.id`, required |

## Relationship between tasks and categories

**One-to-many:** one category contains many tasks; each task belongs to exactly one category.

```
categories (1) ────< tasks (many)
   id  ◄──────────── category_id
```

- `categories.id` is the **primary key** (uniquely identifies a category).
- `tasks.category_id` is the **foreign key** pointing to it. The database refuses a task whose `category_id` does not exist, and refuses to delete a category that still has tasks (`ON DELETE RESTRICT`).
- Joining is done by PostgREST through *resource embedding*: `select=*,categories(name)` follows the foreign key and returns each task with its category name.

Equivalent SQL:

```sql
select t.id, t.title, t.completed, c.name as category
from tasks t
join categories c on c.id = t.category_id
where c.id = 1 and t.completed = false;
```

## Security

- `config.json` contains only the **public anon key**, which is designed to be exposed in browser code. No service-role key or database password is stored anywhere in this repository.
- **Row Level Security** is enabled on both tables. Anonymous users may read/create/update/delete categories and tasks – nothing else. The foreign key still stops a category from being deleted while it has tasks.
- All user text is inserted with `textContent`, never `innerHTML`, so it cannot inject HTML/JavaScript.
- Use a separate Supabase project for this assignment so the earlier assignment's database is untouched.

## Setup

1. Create a **new** Supabase project.
2. Open **SQL Editor**, paste the contents of `database.sql`, run it.
3. Open **Project Settings → API**, copy the *Project URL* and the *anon public* key into `config.json`.
4. Enable GitHub Pages (Settings → Pages → deploy from `main`, root).

## Example REST API requests

Base URL: `https://<project-ref>.supabase.co/rest/v1` – every request carries the headers `apikey: <anon key>` and `Authorization: Bearer <anon key>`.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/categories?select=*` | All categories |
| POST | `/categories` body `{"name":"Fitness"}` | Create a category |
| GET | `/tasks?select=*,categories(name)` | Tasks with category names |
| GET | `/tasks?category_id=eq.1` | Tasks in category 1 (University) |
| GET | `/tasks?completed=eq.false` | Incomplete tasks |
| GET | `/tasks?select=*,categories(name)&category_id=eq.1&completed=eq.false` | Incomplete University tasks (both filters) |
| PATCH | `/tasks?id=eq.1` body `{"category_id":2}` | Move task 1 to category 2 |
| POST | `/tasks` body `{"title":"Read","category_id":1}` | Create a task |
| DELETE | `/tasks?id=eq.1` | Delete task 1 |
| PATCH | `/categories?id=eq.4` body `{"name":"Health"}` | Rename category 4 |
| DELETE | `/categories?id=eq.4` | Delete category 4 (only if it has no tasks) |

Example with `curl`:

```bash
curl "https://<project-ref>.supabase.co/rest/v1/tasks?select=*,categories(name)&completed=eq.false" \
  -H "apikey: <anon key>" -H "Authorization: Bearer <anon key>"
```

The IDs above (`1`, `2`) exist in the sample data inserted by `database.sql`. The application shows its last request at the bottom of the page ("Last REST request").

## Pull Requests

- Partner's statistics page: [Pull Request #1 (merged)](https://github.com/okavsar9-boop/vistula-task-manager-extended/pull/1)
- My equivalent contribution to my partner's repository: [Pull Request #1 (merged)](https://github.com/vistula-team-project-64613/vistula-task-manager-extended/pull/1)
