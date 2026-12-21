# United Dashboard MCP server

Lets an AI agent such as Hermes read your dashboard: finance, debts, habits and content. It is read only. It has no tools that change data, and it blocks every request except signing in and reading.

The calendar is not included. Its events come from Google Calendar in the browser and are not stored in Supabase.

| Tool | What it answers |
| --- | --- |
| `finance_summary` | Spending, income and net between two dates, with spending per category |
| `list_expenses` | Individual expenses, filtered by date, category, type, person or text |
| `list_income` | Individual income entries |
| `list_debts` | Who owes you money |
| `habit_progress` | Which days each habit was done, and whether the weekly goal was met |
| `list_content` | Content ideas by status, pillar, post date or text |
| `get_content_idea` | One idea in full, including its script |

## Connect it to Hermes

Run these on the machine Hermes runs on. It needs Node 22 or newer (`node -v`).

1. Get the code and install it:

   ```bash
   git clone https://github.com/J3rey/United-Dashboard.git ~/united-dashboard
   cd ~/united-dashboard/mcp && npm ci
   ```

2. Add these four lines to `~/.hermes/.env`, with your own values. The Supabase values are the `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` the website uses. The email and password are your dashboard login. If the password has a space, `#` or `$`, wrap it in double quotes.

   ```
   DASHBOARD_SUPABASE_URL=
   DASHBOARD_SUPABASE_ANON_KEY=
   DASHBOARD_EMAIL=
   DASHBOARD_PASSWORD=
   ```

3. Add this to `~/.hermes/config.yaml`, with the full path to the folder from step 1:

   ```yaml
   mcp_servers:
     united_dashboard:
       command: "node"
       args: ["/home/YOU/united-dashboard/mcp/src/index.js"]
       env:
         DASHBOARD_SUPABASE_URL: "${DASHBOARD_SUPABASE_URL}"
         DASHBOARD_SUPABASE_ANON_KEY: "${DASHBOARD_SUPABASE_ANON_KEY}"
         DASHBOARD_EMAIL: "${DASHBOARD_EMAIL}"
         DASHBOARD_PASSWORD: "${DASHBOARD_PASSWORD}"
   ```

4. Run `hermes mcp test united_dashboard`. It should find 7 tools. If it says "Connection closed", the reason is in `~/.hermes/logs/mcp-stderr.log`. If it cannot find `node`, use the full path from `which node` as `command`.

5. Restart Hermes and ask it something like "how much did I spend this month?". Step 4 does not sign in, so this is what proves your login works.

## Develop

`npm test` starts the server against a fake Supabase and calls every tool through a real MCP client. To run it by hand, copy `.env.example` to `.env`, fill it in, and run `node --env-file=.env src/index.js`.
