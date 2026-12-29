josjis staking

A dedicated staking application for the JosJis ecosystem.

- Website: https://staking.josjis.dev
- Main Website: https://josjis.dev
- Repository: https://github.com/josjis-dev/josjis-staking

Overview

josjis-staking provides a web interface for interacting with the configured JosJis staking deployment.

The application supports:

- Wallet connection and account synchronization.
- JJS token balance display.
- Staking with configurable durations.
- Reward estimation.
- Staking position discovery and management.
- Principal withdrawal.
- Reward claiming.
- Dashboard refresh and position tracking.
- Transaction status feedback.

The application uses the central JosJis infrastructure for configuration and shared Web3 functionality.

Architecture

The JosJis ecosystem follows a centralized infrastructure architecture.

`josjis-code` is the central source for shared services, served from `https://code.josjis.dev/`, while each subdomain provides its own application functionality.

Central infrastructure

The `josjis-code` repository provides:

- Central application configuration.
- Web3 Core services.
- RPC management.
- Network and contract registries.
- Wallet management.
- Transaction management.
- Shared UI components.
- Explorer and network metadata.

Staking application

The staking subdomain contains application-specific functionality:

- Staking interface.
- Dashboard.
- Position management.
- Staking forms.
- Transaction workflows.
- Wallet event handling.

The staking application does not maintain a separate source of truth for central network or contract configuration.

Project Structure

josjis-staking/
├── .github/
│   └── workflows/
│       └── update-tree.yml
├── assets/
│   ├── css/
│   │   ├── 404.css
│   │   └── staking.css
│   └── js/
│       ├── staking/
│       │   ├── app.js
│       │   ├── contract-controller.js
│       │   ├── dashboard-controller.js
│       │   ├── dom.js
│       │   ├── events.js
│       │   ├── form-controller.js
│       │   ├── positions-ui.js
│       │   ├── state.js
│       │   ├── transaction-controller.js
│       │   ├── ui.js
│       │   └── wallet-controller.js
│       ├── 404.js
│       ├── shared-layout.js
│       └── staking.js
├── modules/
│   ├── config.js
│   ├── contracts.js
│   ├── dashboard.js
│   ├── helpers.js
│   ├── positions.js
│   ├── staking-actions.js
│   └── wallet.js
├── test/
│   ├── staking-test.css
│   ├── staking-test.html
│   └── staking-test.js
├── 404.html
├── CNAME
├── index.html
├── index.js
└── README.md

Application Entry Point

The application is initialized through:

<script type="module" src="./assets/js/staking.js"></script>

The entry point imports the application bootstrap:

import "./staking/app.js";

The main application initialization is handled by:

"assets/js/staking/app.js"

Application Modules

Application controllers

File| Responsibility
"app.js"| Application initialization and lifecycle
"dom.js"| DOM element references
"state.js"| Application state and control variables
"ui.js"| UI updates and button states
"events.js"| Application event listeners
"wallet-controller.js"| Wallet synchronization and lifecycle
"contract-controller.js"| Staking contract initialization
"dashboard-controller.js"| Dashboard data and refresh
"positions-ui.js"| Staking position rendering
"form-controller.js"| Staking form and reward estimation
"transaction-controller.js"| Stake, withdraw, and claim workflows

Application service modules

File| Responsibility
"config.js"| Central configuration integration
"wallet.js"| Wallet and provider integration
"contracts.js"| Contract validation and read operations
"dashboard.js"| Dashboard data retrieval
"positions.js"| Staking position discovery and data
"staking-actions.js"| Staking transaction operations
"helpers.js"| Shared application utilities

Configuration

The staking application consumes the central configuration provided by:

"https://code.josjis.dev/config/config-loader.js"

Configuration includes network information, contract metadata, explorer details, staking settings, and application parameters.

Do not duplicate central configuration values in this repository.

Avoid hardcoding:

- Contract addresses.
- RPC endpoints.
- Chain identifiers.
- Explorer URLs.
- Token metadata.
- Network settings.
- Staking parameters managed centrally.

Application-specific settings should remain in their appropriate application modules.

Web3 Integration

The application uses the shared JosJis Web3 infrastructure.

Shared functionality is loaded from `https://code.josjis.dev/` and includes:

- RPC provider management.
- Network validation.
- Wallet state synchronization.
- Contract registry access.
- Signer management.
- Transaction handling.

The staking application should consume these shared services rather than implementing duplicate infrastructure.

Wallet

Wallet functionality includes:

- Connecting a wallet.
- Synchronizing the active account.
- Detecting account changes.
- Detecting network changes.
- Tracking provider changes.
- Validating the active wallet before transactions.

Wallet state must be synchronized before executing transaction workflows.

Staking Position Discovery

The application discovers staking positions through the staking contract's position index.

The discovery process uses:

1. "nextPositionId()" to determine the next available position ID.
2. "positions(id)" to retrieve individual position data.
3. Wallet address comparison to identify positions belonging to the connected account.
4. Batched RPC requests to process position IDs.
5. Cached scan progress to avoid repeating completed scans unnecessarily.

Why position indexing is used

The application does not depend on scanning historical "Staked" events with "eth_getLogs" to discover positions.

This avoids historical block-range limitations imposed by RPC providers.

Instead, the application reads position records directly from the contract.

Position scanning behavior

- Position IDs are read from the contract's position index.
- Position records are processed in batches.
- Positions are filtered by the connected wallet address.
- Scan results are cached for subsequent requests.
- Newly created position IDs can be scanned on later refreshes.

The contract ABI does not expose a "getUserPositionIds()" method. Therefore, discovering a wallet's positions requires checking the available position IDs and matching their owner addresses.

The first scan for a wallet may take longer when the contract contains many positions.

Staking Operations

Stake

1. Validate wallet connection.
2. Validate the active network.
3. Validate the staking contract.
4. Validate the selected duration.
5. Validate the staking amount.
6. Check token allowance.
7. Request approval when necessary.
8. Submit the staking transaction.
9. Refresh dashboard data and positions.

Withdraw Principal

1. Validate wallet and network.
2. Validate the selected staking position.
3. Verify withdrawal eligibility.
4. Submit the withdrawal transaction.
5. Refresh position data.

Claim Rewards

1. Validate wallet and network.
2. Validate the selected staking position.
3. Verify reward claim eligibility.
4. Submit the reward claim transaction.
5. Refresh position data.

Transaction outcomes must be distinguished from subsequent dashboard refresh errors.

User Interface

The main interface is defined in:

"index.html"

Styles are maintained in:

"assets/css/staking.css"

Shared header, footer, and Web3 functionality are loaded from `josjis-code`.

Development Guidelines

1. Keep application-specific logic inside the appropriate modules.
2. Keep "staking.js" as a lightweight entry point.
3. Keep application initialization inside "staking/app.js".
4. Keep wallet logic inside the wallet modules and controller.
5. Keep transaction workflows inside the transaction modules and controller.
6. Use the central `josjis-code` configuration and Web3 infrastructure.
7. Avoid duplicate contract addresses and network configuration.
8. Avoid unnecessary global variables.
9. Clean up event listeners and intervals when the application is destroyed.
10. Validate wallet state before executing transactions.
11. Keep JavaScript modules focused on a single responsibility.
12. Use English for code comments, identifiers, and UI messages.

Deployment

The application is deployed through GitHub Pages using the configured custom domain.

Custom domain:

"staking.josjis.dev"

The "CNAME" file defines the custom domain.

The GitHub Actions workflow:

".github/workflows/update-tree.yml"

generates the repository structure file:

"tree.txt"

Project Tree

The current repository structure is maintained in:

"tree.txt"

This file is generated automatically by the GitHub Actions workflow.

Security Considerations

- Never request or store wallet private keys.
- Never expose secret credentials in client-side code.
- Validate the wallet account and network before transactions.
- Validate contract addresses through the central registry.
- Handle rejected and failed transactions safely.
- Do not assume a transaction succeeded until its result is confirmed.
- Do not treat a dashboard refresh failure as proof that an already-confirmed transaction failed.

License

Copyright © JosJis.

All rights reserved unless otherwise specified.


Read Provider and RPC Fallback

`modules/read-provider.js` performs read-only contract calls through the shared Core RPC service. When the Core RPC layer reports a recognized transient network failure, it may retry the read through the connected wallet provider after validating the wallet network and account.

Transient error classification is isolated in `modules/rpc-error-classifier.mjs`. Contract reverts, wallet rejection, and ordinary application validation errors should not trigger the wallet fallback.

Automated Tests

The repository includes Node.js unit tests for the pure RPC error classifier:

```bash
node --test test/unit/*.test.mjs
```

The GitHub Actions validation workflow runs these tests on pull requests and pushes to `main`, in addition to checking JavaScript syntax. The tests do not connect to a wallet, send transactions, or call the Polygon network.

Current service modules include `read-provider.js` for resilient read access and `rpc-error-classifier.mjs` for deterministic classification tests. Browser-dependent staking diagnostics remain available through `test/staking-test.html`.
