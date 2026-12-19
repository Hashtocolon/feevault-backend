# Zoop Admin — Control Tower (React)

React + Vite rebuild of the Zoop cold-chain admin panel with a new "cold-chain ledger" design.

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

First visit shows the sign-in screen — choose **Sign up** to create a demo account
(stored in this browser's localStorage only, as in the original prototype).

## Structure

```
src/
  App.jsx                 shell, routing (#/page), modal + toast state
  styles.css              full design system (tokens, components, responsive)
  context/AppContext.jsx  go(), toast(), openForm(), openReview(), openDetail(), openClaim()
  data/nav.js             sidebar groups + icons + counts
  data/forms.js           every modal form, declared as data
  lib/auth.js             demo sign-in / sign-up / sign-out (SHA-256, localStorage)
  lib/csv.js              CSV export
  components/             Sidebar, Topbar (Ctrl+K module search), DataTable, Modal,
                          RouteMap (animated SVG), AuthScreen, ui primitives
  pages/
    Operations.jsx        Dashboard, Live trip monitor, Dispatch
    Compliance.jsx        Verification queues, Customers & credit, Partners & fleet
    Quality.jsx           Alerts & incidents, Claims, Support desk
    Finance.jsx           Finance & settlements, Expense approvals
    Governance.jsx        Master configuration, Devices, Reports, Audit & security
```

All data is sample data held in each page file — swap the arrays for API calls when wiring up a backend.
