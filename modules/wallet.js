
/**
 * ============================================================
 * PROJECT: josjis
 * MODULE: STAKING WALLET
 * FILE: modules/wallet.js
 * ============================================================
 *
 * PURPOSE:
 * Manages wallet sessions through JosJis Core and AppKit.
 *
 * RESPONSIBILITIES:
 * - Initialize the EIP-1193 provider.
 * - Synchronize AppKit account and network state.
 * - Manage wallet subscriptions.
 * - Validate wallet account and chain.
 * - Create and validate wallet signers.
 * - Provide read/write contract instances.
 * - Clear stale wallet references.
 *
 * ============================================================
 */

// ============================================================
// 1. IMPORTS
// ============================================================

import {
    configReady,
    getConfig
} from "https://code.josjis.dev/config/config-loader.js";

await configReady;

const APP_CONFIG = getConfig();

if (
    typeof APP_CONFIG?.dependencies?.ethers?.source !== "string" ||
    !APP_CONFIG.dependencies.ethers.source.trim()
) {
    throw new Error(
        "Central ethers dependency configuration is unavailable."
    );
}

const { Contract } = await import(
    APP_CONFIG.dependencies.ethers.source
);

if (typeof Contract !== "function") {
    throw new Error(
        "Ethers Contract constructor is unavailable."
    );
}

import {
    Wallet
} from "https://code.josjis.dev/core/public/wallet.js";

import {
    Transaction
} from "https://code.josjis.dev/core/public/transaction.js";

import {
    CONFIG,
    TOKEN_ABI,
    STAKING_ABI
} from "./config.js";

// ============================================================
// 2. CONFIGURATION VALIDATION
// ============================================================

if (
    !Number.isSafeInteger(Number(CONFIG.chainId)) ||
    Number(CONFIG.chainId) <= 0
) {
    throw new Error(
        "Staking wallet requires a valid configured network."
    );
}

function validateAddress(address, label = "Wallet") {
    if (
        typeof address !== "string" ||
        !/^0x[a-fA-F0-9]{40}$/.test(address)
    ) {
        throw new Error(
            `${label} address is invalid.`
        );
    }

    return address;
}

function normalizeAddress(address) {
    if (
        typeof address !== "string" ||
        !address.trim()
    ) {
        return null;
    }

    const normalized = address.trim();

    return /^0x[a-fA-F0-9]{40}$/.test(normalized)
        ? normalized
        : null;
}

function normalizeChainId(chainId) {
    if (
        chainId === undefined ||
        chainId === null ||
        chainId === ""
    ) {
        return null;
    }

    try {
        let normalized;

        if (typeof chainId === "string") {
            if (!/^0x[0-9a-f]+$/i.test(chainId) &&
                !/^\d+$/.test(chainId)) {
                return null;
            }

            normalized = Number(BigInt(chainId));
        } else {
            normalized = Number(chainId);
        }

        return Number.isSafeInteger(normalized) &&
            normalized > 0
            ? normalized
            : null;

    } catch {
        return null;
    }
}

// ============================================================
// 3. LOCAL SESSION STATE
// ============================================================

let walletProvider = null;
let rawWalletProvider = null;
let browserProvider = null;
let walletSigner = null;

let walletAddress = null;
let walletChainId = null;

let providerInitialization = null;
let walletListenersCleanup = null;

const subscriptionListeners = {
    provider: new Set(),
    account: new Set(),
    network: new Set(),
    state: new Set()
};

const coreSubscriptions = {
    provider: null,
    account: null,
    network: null,
    state: null
};

// ============================================================
// 4. PROVIDER VALIDATION
// ============================================================

export function validateWalletProvider(provider) {
    if (
        !provider ||
        typeof provider.request !== "function"
    ) {
        throw new Error(
            "Invalid wallet provider. Reconnect your wallet."
        );
    }

    return true;
}

function isUniversalProvider(provider) {
    return Boolean(
        provider &&
        provider.rpcProviders &&
        typeof provider.request === "function"
    );
}

function invalidateLocalSignerReferences() {
    browserProvider = null;
    walletSigner = null;
}

function readAppKitSession() {
    try {
        return {
            address: normalizeAddress(
                Wallet.getAddress()
            ),
            chainId: normalizeChainId(
                Wallet.getChainId()
            )
        };

    } catch (error) {
        console.error(
            "[JJS Wallet] Unable to read AppKit session:",
            error
        );

        return null;
    }
}

function syncCoreProviderReferences() {
    walletProvider =
        Transaction.getWalletProvider();

    return walletProvider;
}

// ============================================================
// 5. PROVIDER NETWORK VALIDATION
// ============================================================

async function readProviderChainId(provider = null) {
    const activeProvider =
        provider || Transaction.getWalletProvider();

    if (!activeProvider) {
        throw new Error(
            "Wallet provider is unavailable."
        );
    }

    validateWalletProvider(activeProvider);

    let result;

    try {
        result = await activeProvider.request({
            method: "eth_chainId"
        });

    } catch (error) {
        console.error(
            "[JJS Wallet] Failed to read wallet chain ID:",
            error
        );

        throw new Error(
            "Unable to read the wallet network. Check your wallet connection."
        );
    }

    const chainId = normalizeChainId(result);

    if (chainId === null) {
        throw new Error(
            "Wallet returned an invalid network ID."
        );
    }

    return chainId;
}

async function readProviderAccounts(provider = null) {
    const activeProvider =
        provider || Transaction.getWalletProvider();

    if (!activeProvider) {
        throw new Error(
            "Wallet provider is unavailable."
        );
    }

    validateWalletProvider(activeProvider);

    const accounts = await activeProvider.request({
        method: "eth_accounts"
    });

    if (!Array.isArray(accounts)) {
        throw new Error(
            "Wallet returned an invalid account list."
        );
    }

    return accounts
        .map(normalizeAddress)
        .filter(Boolean);
}

async function validateActiveWallet(
    expectedAddress = null,
    expectedChainId = CONFIG.chainId
) {
    const provider =
        Transaction.getWalletProvider();

    validateWalletProvider(provider);

    const [
        chainId,
        accounts
    ] = await Promise.all([
        readProviderChainId(provider),
        readProviderAccounts(provider)
    ]);

    if (chainId !== Number(expectedChainId)) {
        throw new Error(
            "Please switch your wallet to the configured network."
        );
    }

    if (accounts.length === 0) {
        throw new Error(
            "No connected wallet account found."
        );
    }

    const address = accounts[0];

    if (
        expectedAddress &&
        address.toLowerCase() !==
        expectedAddress.toLowerCase()
    ) {
        throw new Error(
            "Wallet account changed. Please reconnect your wallet."
        );
    }

    const session = readAppKitSession();

    if (
        session?.address &&
        session.address.toLowerCase() !==
        address.toLowerCase()
    ) {
        throw new Error(
            "Wallet account does not match the AppKit session."
        );
    }

    if (
        session?.chainId !== null &&
        session?.chainId !== undefined &&
        session.chainId !== chainId
    ) {
        throw new Error(
            "Wallet network does not match the AppKit session."
        );
    }

    return {
        provider,
        address,
        chainId
    };
}

// ============================================================
// 6. PROVIDER MANAGEMENT
// ============================================================

export function setWalletProvider(provider) {
    if (!provider) {
        clearWalletSession();
        return false;
    }

    validateWalletProvider(provider);

    const previousProvider =
        Transaction.getWalletProvider();

    if (provider !== previousProvider) {
        Transaction.setWalletProvider(provider);
        invalidateLocalSignerReferences();
    }

    walletProvider =
        Transaction.getWalletProvider();

    if (!walletProvider) {
        throw new Error(
            "JosJis Core could not initialize the wallet provider."
        );
    }

    rawWalletProvider = provider;

    console.log(
        "[JJS Wallet] Provider registered through JosJis Core."
    );

    console.log(
        "[JJS Wallet] Universal Provider:",
        isUniversalProvider(provider)
    );

    return true;
}

export function getWalletProvider() {
    return syncCoreProviderReferences();
}

export function syncAppKitAccount() {
    const session = readAppKitSession();

    if (!session) {
        return null;
    }

    const previousAddress = walletAddress;
    const previousChainId = walletChainId;

    if (
        previousAddress !== session.address ||
        previousChainId !== session.chainId
    ) {
        invalidateLocalSignerReferences();
    }

    walletAddress = session.address;
    walletChainId = session.chainId;

    if (!walletAddress) {
        return null;
    }

    return {
        address: walletAddress,
        chainId: walletChainId
    };
}

// ============================================================
// 7. INITIALIZE PROVIDER
// ============================================================

export async function initializeWalletProvider() {
    if (providerInitialization) {
        return providerInitialization;
    }

    providerInitialization = (async () => {
        try {
            const existingProvider =
                Transaction.getWalletProvider();

            if (existingProvider) {
                validateWalletProvider(existingProvider);

                walletProvider = existingProvider;

                return walletProvider;
            }

            const initializedBrowserProvider =
                await Transaction.getBrowserProvider();

            const initializedProvider =
                Transaction.getWalletProvider();

            if (
                !initializedProvider ||
                !initializedBrowserProvider
            ) {
                throw new Error(
                    "AppKit EVM provider could not be initialized."
                );
            }

            validateWalletProvider(initializedProvider);

            walletProvider = initializedProvider;
            browserProvider = initializedBrowserProvider;

            console.log(
                "[JJS Wallet] Provider initialized through Core."
            );

            return walletProvider;

        } catch (error) {
            console.error(
                "[JJS Wallet] Provider initialization error:",
                error
            );

            walletProvider =
                Transaction.getWalletProvider();

            return walletProvider || null;

        } finally {
            providerInitialization = null;
        }
    })();

    return providerInitialization;
}

// ============================================================
// 8. SUBSCRIPTION MANAGEMENT
// ============================================================

function notifySubscriptionListeners(type, payload) {
    const listeners = subscriptionListeners[type];

    if (!listeners) {
        return;
    }

    for (const listener of [...listeners]) {
        try {
            listener(payload);

        } catch (error) {
            console.error(
                `[JJS Wallet] ${type} callback error:`,
                error
            );
        }
    }
}

function registerSubscription(
    type,
    callback,
    subscribe,
    normalize
) {
    if (typeof callback !== "function") {
        return () => {};
    }

    const listeners =
        subscriptionListeners[type];

    if (!listeners) {
        throw new Error(
            "Unsupported wallet subscription type."
        );
    }

    listeners.add(callback);

    if (!coreSubscriptions[type]) {
        try {
            const unsubscribe = subscribe(payload => {
                try {
                    const normalizedPayload =
                        normalize(payload);

                    notifySubscriptionListeners(
                        type,
                        normalizedPayload
                    );

                } catch (error) {
                    console.error(
                        `[JJS Wallet] ${type} event error:`,
                        error
                    );
                }
            });

            coreSubscriptions[type] =
                typeof unsubscribe === "function"
                    ? unsubscribe
                    : () => {};

        } catch (error) {
            listeners.delete(callback);
            throw error;
        }
    }

    let active = true;

    return () => {
        if (!active) {
            return;
        }

        active = false;
        listeners.delete(callback);

        if (listeners.size === 0) {
            const unsubscribe =
                coreSubscriptions[type];

            coreSubscriptions[type] = null;

            if (typeof unsubscribe === "function") {
                try {
                    unsubscribe();

                } catch (error) {
                    console.error(
                        `[JJS Wallet] ${type} unsubscribe error:`,
                        error
                    );
                }
            }
        }
    };
}

// ============================================================
// 9. PROVIDER SUBSCRIPTION
// ============================================================

export function subscribeWalletProvider(
    callback = () => {}
) {
    let active = true;

    const unsubscribe = registerSubscription(
        "provider",
        callback,
        handler => Wallet.subscribeProviders(handler),
        providers => {
            const provider =
                providers?.eip155 || null;

            if (!provider) {
                walletProvider = null;
                rawWalletProvider = null;

                invalidateLocalSignerReferences();

                return {
                    provider: null,
                    error: null
                };
            }

            setWalletProvider(provider);

            return {
                provider: walletProvider,
                error: null
            };
        }
    );

    initializeWalletProvider()
        .then(provider => {
            if (!active || !provider) {
                return;
            }

            callback({
                provider,
                error: null
            });
        })
        .catch(error => {
            if (!active) {
                return;
            }

            callback({
                provider: null,
                error
            });
        });

    return () => {
        active = false;
        unsubscribe();
    };
}

// ============================================================
// 10. ACCOUNT SUBSCRIPTION
// ============================================================

export function subscribeWalletAccount(
    callback = () => {}
) {
    return registerSubscription(
        "account",
        callback,
        handler => Wallet.subscribeAccount(handler),
        account => {
            const session = syncAppKitAccount();

            return {
                ...(account || {}),
                address: session?.address || null,
                chainId: session?.chainId ?? null,
                provider: Transaction.getWalletProvider()
            };
        }
    );
}

// ============================================================
// 11. NETWORK SUBSCRIPTION
// ============================================================

export function subscribeWalletNetwork(
    callback = () => {}
) {
    return registerSubscription(
        "network",
        callback,
        handler => Wallet.subscribeNetwork(handler),
        network => {
            const session = readAppKitSession();

            const nextChainId =
                session?.chainId ??
                normalizeChainId(network?.chainId);

            if (walletChainId !== nextChainId) {
                invalidateLocalSignerReferences();
            }

            walletChainId = nextChainId;

            return {
                ...(network || {}),
                chainId: walletChainId
            };
        }
    );
}

// ============================================================
// 12. STATE SUBSCRIPTION
// ============================================================

export function subscribeWalletState(
    callback = () => {}
) {
    return registerSubscription(
        "state",
        callback,
        handler => Wallet.subscribeState(handler),
        () => syncAppKitAccount()
    );
}

// ============================================================
// 13. INITIALIZE ALL LISTENERS
// ============================================================

export function initializeWalletListeners(
    callbacks = {}
) {
    if (walletListenersCleanup) {
        walletListenersCleanup();
        walletListenersCleanup = null;
    }

    const unsubscribers = [];

    try {
        unsubscribers.push(
            subscribeWalletState(
                callbacks.onState || (() => {})
            )
        );

        unsubscribers.push(
            subscribeWalletAccount(
                callbacks.onAccount || (() => {})
            )
        );

        unsubscribers.push(
            subscribeWalletNetwork(
                callbacks.onNetwork || (() => {})
            )
        );

        unsubscribers.push(
            subscribeWalletProvider(
                callbacks.onProvider || (() => {})
            )
        );

    } catch (error) {
        for (const unsubscribe of unsubscribers) {
            unsubscribe();
        }

        throw error;
    }

    syncAppKitAccount();

    let active = true;

    walletListenersCleanup = () => {
        if (!active) {
            return;
        }

        active = false;

        for (const unsubscribe of unsubscribers) {
            unsubscribe();
        }
    };

    return walletListenersCleanup;
}

// ============================================================
// 14. CREATE BROWSER PROVIDER
// ============================================================

export async function createBrowserProvider(
    provider = null
) {
    if (provider) {
        validateWalletProvider(provider);

        const currentProvider =
            Transaction.getWalletProvider();

        if (provider !== currentProvider) {
            setWalletProvider(provider);
        }
    }

    const initializedProvider =
        await Transaction.getBrowserProvider();

    if (!initializedProvider) {
        invalidateLocalSignerReferences();

        throw new Error(
            "JosJis Core BrowserProvider is unavailable."
        );
    }

    browserProvider = initializedProvider;

    walletProvider =
        Transaction.getWalletProvider();

    return browserProvider;
}

// ============================================================
// 15. GET CONNECTED ADDRESS
// ============================================================

export async function getConnectedAddress(
    provider = null
) {
    const activeProvider =
        provider || Transaction.getWalletProvider();

    if (activeProvider) {
        validateWalletProvider(activeProvider);

        const accounts = await readProviderAccounts(
            activeProvider
        );

        if (accounts.length > 0) {
            walletAddress = accounts[0];

            return accounts[0];
        }
    }

    const address = normalizeAddress(
        Wallet.getAddress()
    );

    if (address) {
        walletAddress = address;

        return address;
    }

    throw new Error(
        "No connected wallet account found."
    );
}

// ============================================================
// 16. GET WALLET SIGNER
// ============================================================

export async function getWalletSigner(provider = null) {
    if (provider) {
        setWalletProvider(provider);
    }

    let activeProvider =
        Transaction.getWalletProvider();

    if (!activeProvider) {
        await initializeWalletProvider();

        activeProvider =
            Transaction.getWalletProvider();
    }

    if (!activeProvider) {
        throw new Error(
            "Wallet provider is unavailable."
        );
    }

    const initialSession =
        syncAppKitAccount();

    if (!initialSession?.address) {
        throw new Error(
            "Wallet is not connected."
        );
    }

    if (
        initialSession.chainId !==
        Number(CONFIG.chainId)
    ) {
        throw new Error(
            "Please switch your wallet to the configured network."
        );
    }

    const initialChainId =
        await readProviderChainId(activeProvider);

    if (initialChainId !== Number(CONFIG.chainId)) {
        throw new Error(
            "Please switch your wallet to the configured network."
        );
    }

    const initialAccounts =
        await readProviderAccounts(activeProvider);

    if (
        initialAccounts.length === 0 ||
        initialAccounts[0].toLowerCase() !==
        initialSession.address.toLowerCase()
    ) {
        throw new Error(
            "Wallet account does not match the AppKit session."
        );
    }

    const signer =
        await Transaction.getWalletSigner();

    if (!signer) {
        throw new Error(
            "JosJis Core wallet signer is unavailable."
        );
    }

    const initializedBrowserProvider =
        await Transaction.getBrowserProvider();

    if (!initializedBrowserProvider) {
        invalidateLocalSignerReferences();

        throw new Error(
            "JosJis Core BrowserProvider is unavailable."
        );
    }

    const signerAddress = validateAddress(
        await signer.getAddress(),
        "Signer"
    );

    const [
        currentSession,
        latestChainId,
        latestAccounts
    ] = await Promise.all([
        Promise.resolve(readAppKitSession()),
        readProviderChainId(activeProvider),
        readProviderAccounts(activeProvider)
    ]);

    if (
        !currentSession?.address ||
        currentSession.chainId !== Number(CONFIG.chainId) ||
        latestChainId !== Number(CONFIG.chainId) ||
        latestAccounts.length === 0 ||
        latestAccounts[0].toLowerCase() !==
        signerAddress.toLowerCase() ||
        currentSession.address.toLowerCase() !==
        signerAddress.toLowerCase() ||
        initialSession.address.toLowerCase() !==
        currentSession.address.toLowerCase()
    ) {
        invalidateLocalSignerReferences();

        throw new Error(
            "Wallet account or network changed. Please reconnect your wallet."
        );
    }

    walletProvider =
        Transaction.getWalletProvider();

    browserProvider = initializedBrowserProvider;
    walletSigner = signer;

    walletAddress = signerAddress;
    walletChainId = latestChainId;

    return walletSigner;
}

// ============================================================
// 17. GET SIGNER CONTRACTS
// ============================================================

export async function getSignerContracts() {
    const session = syncAppKitAccount();

    if (!session?.address) {
        throw new Error(
            "Wallet is not connected."
        );
    }

    if (
        session.chainId !== Number(CONFIG.chainId)
    ) {
        throw new Error(
            "Please switch your wallet to the configured network."
        );
    }

    const signer = await getWalletSigner();

    const currentBrowserProvider =
        await createBrowserProvider();

    const activeProvider =
        Transaction.getWalletProvider();

    const [
        chainId,
        address,
        currentSession,
        accounts
    ] = await Promise.all([
        readProviderChainId(activeProvider),
        signer.getAddress(),
        Promise.resolve(readAppKitSession()),
        readProviderAccounts(activeProvider)
    ]);

    if (
        chainId !== Number(CONFIG.chainId) ||
        !currentSession?.address ||
        currentSession.chainId !== Number(CONFIG.chainId) ||
        currentSession.address.toLowerCase() !==
        address.toLowerCase() ||
        accounts.length === 0 ||
        accounts[0].toLowerCase() !== address.toLowerCase()
    ) {
        invalidateLocalSignerReferences();

        throw new Error(
            "Wallet account or network mismatch. Reconnect your wallet."
        );
    }

    const tokenContract = new Contract(
        CONFIG.tokenAddress,
        TOKEN_ABI,
        signer
    );

    const stakingContract = new Contract(
        CONFIG.stakingAddress,
        STAKING_ABI,
        signer
    );

    walletProvider =
        Transaction.getWalletProvider();

    browserProvider = currentBrowserProvider;
    walletSigner = signer;

    walletAddress = address;
    walletChainId = chainId;

    return {
        provider: currentBrowserProvider,
        signer,
        address,
        tokenContract,
        stakingContract
    };
}

// ============================================================
// 18. GET WALLET SESSION
// ============================================================

export function getWalletSession() {
    walletProvider =
        Transaction.getWalletProvider();

    const session = readAppKitSession();

    return {
        walletProvider,
        rawWalletProvider,
        browserProvider,
        walletSigner,

        walletAddress:
            session?.address || null,

        walletChainId:
            session?.chainId ?? null,

        connected: Boolean(
            session?.address
        ),

        providerReady: Boolean(
            walletProvider
        )
    };
}

// ============================================================
// 19. CLEAR WALLET SESSION
// ============================================================

export function clearWalletSession() {
    try {
        Transaction.clearWalletSession();

    } catch (error) {
        console.error(
            "[JJS Wallet] Core session cleanup failed:",
            error
        );
    }

    walletProvider = null;
    rawWalletProvider = null;

    browserProvider = null;
    walletSigner = null;

    walletAddress = null;
    walletChainId = null;

    providerInitialization = null;

    console.info(
        "[JJS Wallet] Local wallet session cleared."
    );
}

// ============================================================
// 20. CHECK WALLET CONNECTION
// ============================================================

export async function checkWalletConnection() {
    try {
        const session = syncAppKitAccount();

        if (!session?.address) {
            throw new Error(
                "Wallet is not connected."
            );
        }

        if (
            session.chainId !== Number(CONFIG.chainId)
        ) {
            throw new Error(
                "Please switch your wallet to the configured network."
            );
        }

        const provider =
            Transaction.getWalletProvider() ||
            await initializeWalletProvider();

        if (!provider) {
            throw new Error(
                "EVM wallet provider is unavailable."
            );
        }

        validateWalletProvider(provider);

        const wallet = await validateActiveWallet(
            session.address,
            CONFIG.chainId
        );

        walletAddress = wallet.address;
        walletChainId = wallet.chainId;

        return {
            connected: true,
            address: wallet.address,
            chainId: wallet.chainId,
            provider
        };

    } catch (error) {
        console.error(
            "[JJS Wallet] Connection check failed:",
            error
        );

        return {
            connected: false,
            address:
                normalizeAddress(Wallet.getAddress()),
            provider:
                Transaction.getWalletProvider(),
            error:
                error?.message ||
                "Wallet connection failed."
        };
    }
}
