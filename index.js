
/**
 * ============================================================
 * PROJECT: JOSJIS
 * MODULE: SHARED WEB3 CORE EXPORTS
 * FILE: index.js
 * NETWORK: Polygon Mainnet
 * ============================================================
 *
 * PURPOSE:
 * Provides a centralized access point to the official JosJis
 * Web3 Core modules hosted on code.josjis.dev.
 *
 * ARCHITECTURE:
 * - The official Core implementation is maintained in the
 *   josjis-code repository.
 * - This file only re-exports the official Core modules.
 * - No blockchain providers, wallet instances, or contracts
 *   are initialized locally by this file.
 * - All Core modules are loaded from the official main domain.
 *
 * MODULE RESPONSIBILITIES:
 *
 * 1. RPC
 *    Provides blockchain RPC providers, endpoint health checks,
 *    failover management, and blockchain read requests.
 *
 * 2. Registry
 *    Provides centralized network settings, token addresses,
 *    contract addresses, ABIs, and contract information.
 *
 * 3. Wallet
 *    Provides wallet connection state, account information,
 *    network status, AppKit subscriptions, and session utilities.
 *
 * 4. Token
 *    Provides token information, balances, allowances,
 *    total supply, and read-only token contract access.
 *
 * 5. Data
 *    Provides shared blockchain data management utilities.
 *
 * 6. Transaction
 *    Provides wallet provider and signer management,
 *    token approvals, transaction execution, and transaction
 *    monitoring utilities.
 *
 * 7. Error
 *    Provides centralized error handling and error utilities.
 *
 * IMPORTANT:
 * - Do not duplicate Core implementations in this repository.
 * - Do not initialize another Reown AppKit instance here.
 * - Do not create separate RPC providers or contract registries.
 * - Application modules should reuse these shared exports.
 * - Core changes must be made in the josjis-code repository.
 *
 * USAGE:
 *
 * import {
 *     RPC,
 *     Registry,
 *     Wallet,
 *     Token,
 *     Data,
 *     Transaction,
 *     Error
 * } from "./index.js";
 *
 * ============================================================
 */

// ============================================================
// 1. RPC MANAGER
// ============================================================

/**
 * Official RPC Manager.
 *
 * Handles shared Polygon RPC access, endpoint monitoring,
 * provider health checks, and automatic failover.
 */
export { RPC } from "https://code.josjis.dev/core/public/rpc.js";

// ============================================================
// 2. CONTRACT REGISTRY
// ============================================================

/**
 * Official Contract Registry.
 *
 * Provides centralized network configuration, token details,
 * contract addresses, ABIs, and explorer information.
 */
export { Registry } from "https://code.josjis.dev/core/public/registry.js";

// ============================================================
// 3. WALLET MANAGER
// ============================================================

/**
 * Official Wallet Manager.
 *
 * Provides access to the shared Reown AppKit instance,
 * wallet connection state, account information,
 * network status, and wallet session subscriptions.
 */
export { Wallet } from "https://code.josjis.dev/core/public/wallet.js";

// ============================================================
// 4. TOKEN MANAGER
// ============================================================

/**
 * Official Token Manager.
 *
 * Handles registered token information, balances,
 * allowances, total supply, and token contract access.
 */
export { Token } from "https://code.josjis.dev/core/public/token.js";

// ============================================================
// 5. DATA MANAGER
// ============================================================

/**
 * Official Data Manager.
 *
 * Provides shared utilities for blockchain data handling
 * and application data management.
 */
export { Data } from "https://code.josjis.dev/core/public/data.js";

// ============================================================
// 6. TRANSACTION MANAGER
// ============================================================

/**
 * Official Transaction Manager.
 *
 * Handles wallet provider synchronization, signer access,
 * token approvals, transaction execution, and monitoring.
 *
 * All wallet transaction operations should use this module.
 */
export { Transaction } from "https://code.josjis.dev/core/public/transaction.js";

// ============================================================
// 7. ERROR MANAGER
// ============================================================

/**
 * Official Error Manager.
 *
 * Provides centralized error handling utilities
 * for consistent application error management.
 */
export { Error } from "https://code.josjis.dev/core/public/error.js";
