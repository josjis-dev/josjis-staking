josjis-staking

Official JosJis Staking Application

The official decentralized application for interacting with the JosJis (JJS) staking smart contract on Polygon Mainnet.

- Website: https://josjis.dev/
- Staking Application: https://staking.josjis.dev/
- Network: Polygon Mainnet
- Chain ID: 137
- Token: JJS

---

About

"josjis-staking" is a Web3 application that provides an interface for users to interact with the deployed JosJis staking smart contract.

The application provides the following functionality:

- Connect a compatible Web3 wallet.
- View JJS token balances.
- Review available staking durations.
- Approve JJS token spending.
- Create staking positions.
- Monitor active and completed positions.
- View staking principal and reward information.
- Withdraw eligible staking principal.
- Claim eligible staking rewards.

All blockchain interactions target Polygon Mainnet.

Project Structure

josjis-staking/
├── CNAME
├── README.md
├── PROJECT-TREE.md
├── index.html
├── index.js
│
├── assets/
│   ├── css/
│   │   └── staking.css
│   │
│   └── js/
│       └── staking.js
│
└── modules/
    ├── config.js
    ├── contracts.js
    ├── dashboard.js
    ├── helpers.js
    ├── positions.js
    ├── staking-actions.js
    └── wallet.js

Architecture

The application separates its interface, application controller, staking modules, and shared Web3 infrastructure.

Application Files

File| Responsibility
"index.html"| Main staking application interface
"index.js"| Shared Web3 Core export entry point
"assets/css/staking.css"| Staking page styles
"assets/js/staking.js"| Main application controller

Staking Modules

Module| Responsibility
"modules/config.js"| Loads and validates staking configuration and contract ABIs
"modules/contracts.js"| Read-only staking and token contract operations
"modules/dashboard.js"| Dashboard overview and position data coordination
"modules/helpers.js"| Formatting, validation, and utility functions
"modules/positions.js"| Position discovery, event scanning, caching, and processing
"modules/staking-actions.js"| Staking transactions, approvals, withdrawals, and reward claims
"modules/wallet.js"| Wallet session synchronization and signer access

Shared Web3 Core

JosJis Staking uses the shared Web3 infrastructure maintained in the main JosJis repository.

The shared Core provides:

- RPC management.
- Contract registry.
- Wallet management.
- Token management.
- Blockchain data utilities.
- Transaction management.
- Centralized error management.

Main Core entry point:

https://josjis.dev/assets/js/core/index.js

The root-level "index.js" in this repository is an export gateway for the shared Core modules. It does not contain a separate staking engine or initialize another wallet connection.

Application modules may import the required Core modules directly from the official main domain.

Core implementations are maintained in the main JosJis repository, not duplicated here.

Centralized Configuration

Staking configuration is retrieved from the official JosJis configuration system.

Configuration loader:

https://josjis.dev/config/config-loader.js

Configuration file:

https://josjis.dev/config/app-config.json

The staking application obtains its network, token, contract, transaction, and scanning settings from the centralized configuration.

This architecture helps maintain consistency across the JosJis ecosystem and reduces duplicated configuration values.

Smart Contracts

Item| Value
Network| Polygon Mainnet
Chain ID| "137"
Chain ID (Hex)| "0x89"
Native Currency| POL
Token| JosJis (JJS)
JJS Token Contract| "0x52C8Ff13ada1431376b3E77E8219b644805122dF"
Staking Contract| "0x9b196084F6650bf5A1f38d2Abc0f93358Dc31382"

Staking Contract Explorer:

https://polygonscan.com/address/0x9b196084F6650bf5A1f38d2Abc0f93358Dc31382

JJS Token Explorer:

https://polygonscan.com/token/0x52C8Ff13ada1431376b3E77E8219b644805122dF

Technology Stack

- HTML5
- CSS3
- JavaScript ES Modules
- Ethers.js
- Reown AppKit
- Solidity Smart Contracts
- Polygon Network
- GitHub Pages

Wallet and Transactions

The application uses the shared JosJis wallet infrastructure.

Wallet connection and transaction operations are handled through the shared wallet integration and staking modules.

Users must:

1. Connect a compatible wallet.
2. Select Polygon Mainnet.
3. Approve JJS spending when required.
4. Review each transaction.
5. Confirm transactions in their wallet.

Never share private keys or recovery phrases with this application.

Position History and Caching

The position module retrieves staking position information from blockchain events and contract data.

It uses configurable event scanning, incremental scanning, and browser-side caching to reduce repeated blockchain requests.

Position data should always be verified against the deployed smart contract and the current blockchain state.

Security

- Use the official JosJis application domain.
- Verify the Polygon Mainnet network before signing transactions.
- Review transaction details before confirmation.
- Never disclose private keys or recovery phrases.
- Do not submit confidential wallet credentials to this repository.
- Verify contract addresses through the official configuration and blockchain explorer.

Disclaimer

JosJis Staking is a decentralized application for interacting with the deployed staking smart contract.

Blockchain transactions are irreversible and involve technical and financial risks. Staking terms, eligibility, lock periods, and rewards are governed by the deployed smart contract.

This application does not guarantee profits, rewards, or financial returns. Users are responsible for reviewing the contract rules and understanding the risks before interacting with it.

Official Links

- Website: https://josjis.dev/
- Staking: https://staking.josjis.dev/
- X: https://x.com/JosJisToken
- Telegram: https://t.me/josjis_token
- TikTok: https://www.tiktok.com/@josjistoken

---

JosJis — One token. One community. Many possibilities.
