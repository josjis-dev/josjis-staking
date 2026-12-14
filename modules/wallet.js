
/**
 * ============================================================
 * PROJECT: JOSJIS
 * MODULE: STAKING WALLET
 * FILE: modules/wallet.js
 * NETWORK: Polygon Mainnet
 * ============================================================
 *
 * PURPOSE:
 * Provides wallet connection and signer functionality
 * for the JosJis Staking module through JosJis Core.
 *
 * RESPONSIBILITIES:
 * - Synchronize the shared AppKit wallet session.
 * - Subscribe to wallet, account, network, and provider changes.
 * - Retrieve Core-managed wallet providers and signers.
 * - Create staking-specific token and staking contracts.
 * - Validate connected accounts and the Polygon network.
 * - Prevent duplicate subscriptions and stale signer references.
 *
 * This module does not create an independent wallet connection.
 * ============================================================
 */

// ============================================================
// 1. CENTRAL CONFIGURATION
// ============================================================

import {
    configReady,
    getConfig
} from "https://josjis.dev/config/config-loader.js";

await configReady;

const APP_CONFIG = getConfig();

// ============================================================
// 2. EXTERNAL DEPENDENCIES
// ============================================================

const { Contract } = await import(
    APP_CONFIG.dependencies.ethers.source
);

// ============================================================
// 3. JOSJIS CORE
// ============================================================

import {
    Wallet,
    Transaction
} from "https://josjis.dev/assets/js/core/index.js";

// ============================================================
// 4. STAKING CONFIGURATION
// ============================================================

import {
    CONFIG,
    TOKEN_ABI,
    STAKING_ABI
} from "./config.js";

// ============================================================
// 5. LOCAL WALLET STATE
// ============================================================

let walletProvider = null;
let rawWalletProvider = null;

let browserProvider = null;
let walletSigner = null;

let walletAddress = null;
let walletChainId = null;

let providerInitialization = null;

// ============================================================
// 6. SUBSCRIPTION STATE
// ============================================================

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

let walletListenersCleanup = null;

// ============================================================
// 7. PROVIDER VALIDATION
// ============================================================

/**
 * Validates an EIP-1193-compatible wallet provider.
 *
 * @param {object} provider - Wallet provider to validate.
 * @returns {boolean} True if the provider is valid.
 */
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

/**
 * Checks whether a provider is a Universal Provider.
 *
 * @param {object} provider - Original wallet provider.
 * @returns {boolean} True if the provider is a Universal Provider.
 */
function isUniversalProvider(provider) {
    return Boolean(
        provider &&
        provider.rpcProviders &&
        typeof provider.request === "function"
    );
}

// ============================================================
// 8. LOCAL STATE MANAGEMENT
// ============================================================

/**
 * Invalidates local BrowserProvider and signer references.
 */
function invalidateLocalSignerReferences() {
    browserProvider = null;
    walletSigner = null;
}

/**
 * Synchronizes the provider reference with JosJis Core.
 *
 * @returns {object|null} Core-managed wallet provider.
 */
function syncCoreProviderReferences() {
    walletProvider = Transaction.getWalletProvider();

    return walletProvider;
}

/**
 * Normalizes a wallet address.
 *
 * @param {string|null} address - Wallet address.
 * @returns {string|null} Normalized address.
 */
function normalizeAddress(address) {
    if (
        typeof address !== "string" ||
        !address.trim()
    ) {
        return null;
    }

    return address.trim();
}

/**
 * Normalizes a chain ID.
 *
 * @param {number|string|null} chainId - Chain ID.
 * @returns {number|null} Normalized chain ID.
 */
function normalizeChainId(chainId) {
    if (
        chainId === undefined ||
        chainId === null ||
        chainId === ""
    ) {
        return null;
    }

    const normalized = Number(chainId);

    return Number.isSafeInteger(normalized)
        ? normalized
        : null;
}

/**
 * Safely retrieves the current AppKit session.
 *
 * @returns {object|null} Current wallet session.
 */
function readAppKitSession() {
    try {
        return {
            address: normalizeAddress(Wallet.getAddress()),
            chainId: normalizeChainId(Wallet.getChainId())
        };
    } catch (error) {
        console.error(
            "[JJS Wallet] Unable to read AppKit session:",
            error
        );

        return null;
    }
}

// ============================================================
// 9. SET WALLET PROVIDER
// ============================================================

/**
 * Registers an AppKit or EIP-1193 provider through JosJis Core.
 *
 * @param {object} provider - Original wallet provider.
 * @returns {boolean} True if the provider was registered.
 */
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

// ============================================================
// 10. GET WALLET PROVIDER
// ============================================================

/**
 * Retrieves the provider managed by JosJis Core.
 *
 * @returns {object|null} Core-managed wallet provider.
 */
export function getWalletProvider() {
    return syncCoreProviderReferences();
}

// ============================================================
// 11. SYNCHRONIZE APPKIT ACCOUNT
// ============================================================

/**
 * Synchronizes local wallet information with AppKit.
 *
 * @returns {object|null} Synchronized wallet information.
 */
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
// 12. INITIALIZE WALLET PROVIDER
// ============================================================

/**
 * Initializes the wallet provider through JosJis Core.
 *
 * @returns {Promise<object|null>} Initialized wallet provider.
 */
export async function initializeWalletProvider() {
    if (providerInitialization) {
        return providerInitialization;
    }

    providerInitialization = (async () => {
        try {
            const existingProvider =
                Transaction.getWalletProvider();

            if (existingProvider) {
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
// 13. SUBSCRIPTION MANAGEMENT
// ============================================================

/**
 * Safely notifies registered listeners.
 *
 * @param {string} type - Subscription type.
 * @param {*} payload - Normalized event payload.
 */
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

/**
 * Registers one shared Core subscription per event type.
 *
 * @param {string} type - Subscription type.
 * @param {Function} callback - Event callback.
 * @param {Function} subscribe - Core subscription function.
 * @param {Function} normalize - Event normalization function.
 * @returns {Function} Unsubscribe function.
 */
function registerSubscription(
    type,
    callback,
    subscribe,
    normalize
) {
    if (typeof callback !== "function") {
        return () => {};
    }

    const listeners = subscriptionListeners[type];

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
// 14. SUBSCRIBE APPKIT PROVIDER
// ============================================================

/**
 * Subscribes to provider changes through JosJis Core.
 *
 * Callback payload:
 * { provider, error }
 *
 * @param {Function} callback - Provider event callback.
 * @returns {Function} Unsubscribe function.
 */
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

            if (typeof callback === "function") {
                callback({
                    provider,
                    error: null
                });
            }
        })
        .catch(error => {
            if (!active) {
                return;
            }

            if (typeof callback === "function") {
                callback({
                    provider: null,
                    error
                });
            }
        });

    return () => {
        active = false;
        unsubscribe();
    };
}

// ============================================================
// 15. SUBSCRIBE APPKIT ACCOUNT
// ============================================================

/**
 * Subscribes to account changes through JosJis Core.
 *
 * @param {Function} callback - Account event callback.
 * @returns {Function} Unsubscribe function.
 */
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
// 16. SUBSCRIBE APPKIT NETWORK
// ============================================================

/**
 * Subscribes to network changes through JosJis Core.
 *
 * @param {Function} callback - Network event callback.
 * @returns {Function} Unsubscribe function.
 */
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
// 17. SUBSCRIBE APPKIT STATE
// ============================================================

/**
 * Subscribes to general AppKit state changes.
 *
 * @param {Function} callback - State event callback.
 * @returns {Function} Unsubscribe function.
 */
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
// 18. INITIALIZE APPKIT LISTENERS
// ============================================================

/**
 * Initializes all wallet subscriptions used by staking.
 *
 * Calling this function again replaces the previous listener set.
 *
 * @param {object} callbacks - Wallet event callbacks.
 * @returns {Function} Cleanup function.
 */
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
// 19. CREATE BROWSER PROVIDER
// ============================================================

/**
 * Retrieves the shared BrowserProvider from JosJis Core.
 *
 * @param {object} provider - Optional provider to register first.
 * @returns {Promise<object>} Core BrowserProvider.
 */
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
// 20. GET CONNECTED WALLET ADDRESS
// ============================================================

/**
 * Retrieves the connected wallet address.
 *
 * @param {object} provider - Optional wallet provider.
 * @returns {Promise<string>} Connected wallet address.
 */
export async function getConnectedAddress(
    provider = null
) {
    const activeProvider =
        provider || Transaction.getWalletProvider();

    if (activeProvider) {
        validateWalletProvider(activeProvider);

        const accounts = await activeProvider.request({
            method: "eth_accounts"
        });

        if (
            Array.isArray(accounts) &&
            accounts.length > 0 &&
            typeof accounts[0] === "string"
        ) {
            const address = accounts[0];

            walletAddress = address;

            return address;
        }
    }

    const address =
        normalizeAddress(Wallet.getAddress());

    if (address) {
        walletAddress = address;

        return address;
    }

    throw new Error(
        "No connected wallet account found."
    );
}

// ============================================================
// 21. GET WALLET SIGNER
// ============================================================

/**
 * Retrieves and validates the wallet signer through JosJis Core.
 *
 * @param {object} provider - Optional provider to register first.
 * @returns {Promise<object>} Connected wallet signer.
 */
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

    const initialSession = syncAppKitAccount();

    if (!initialSession?.address) {
        throw new Error(
            "Wallet is not connected."
        );
    }

    if (initialSession.chainId !== CONFIG.chainId) {
        throw new Error(
            "Please switch your wallet to Polygon Mainnet."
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

    const signerAddress =
        await signer.getAddress();

    const network =
        await initializedBrowserProvider.getNetwork();

    const signerChainId =
        Number(network.chainId);

    const currentSession = readAppKitSession();

    if (
        !currentSession?.address ||
        currentSession.chainId !== CONFIG.chainId ||
        signerChainId !== CONFIG.chainId ||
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
    walletChainId = signerChainId;

    return walletSigner;
}

// ============================================================
// 22. GET SIGNER CONTRACTS
// ============================================================

/**
 * Creates staking-specific contracts using the Core signer.
 *
 * @returns {Promise<object>} Provider, signer, address, and contracts.
 */
export async function getSignerContracts() {
    const session = syncAppKitAccount();

    if (!session?.address) {
        throw new Error(
            "Wallet is not connected."
        );
    }

    if (session.chainId !== CONFIG.chainId) {
        throw new Error(
            "Please switch your wallet to Polygon Mainnet."
        );
    }

    const signer = await getWalletSigner();

    const currentBrowserProvider =
        await createBrowserProvider();

    const network =
        await currentBrowserProvider.getNetwork();

    const chainId = Number(network.chainId);

    const address =
        await signer.getAddress();

    const currentSession = readAppKitSession();

    if (
        chainId !== CONFIG.chainId ||
        !currentSession?.address ||
        currentSession.chainId !== CONFIG.chainId ||
        currentSession.address.toLowerCase() !==
            address.toLowerCase()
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
// 23. GET WALLET SESSION
// ============================================================

/**
 * Retrieves the current staking wallet session.
 *
 * @returns {object} Current wallet session information.
 */
export function getWalletSession() {
    walletProvider =
        Transaction.getWalletProvider();

    const session = readAppKitSession();

    return {
        walletProvider,
        rawWalletProvider,
        browserProvider,
        walletSigner,

        walletAddress: session?.address || null,
        walletChainId: session?.chainId ?? null,

        connected: Boolean(session?.address),
        providerReady: Boolean(walletProvider)
    };
}

// ============================================================
// 24. CLEAR WALLET SESSION
// ============================================================

/**
 * Clears local wallet references and Core transaction references.
 *
 * This does not disconnect the wallet from Reown AppKit.
 */
export function clearWalletSession() {
    Transaction.clearWalletSession();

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
// 25. CHECK WALLET CONNECTION
// ============================================================

/**
 * Validates the current wallet connection, account, and network.
 *
 * @returns {Promise<object>} Wallet connection validation result.
 */
export async function checkWalletConnection() {
    try {
        const session = syncAppKitAccount();

        if (!session?.address) {
            throw new Error(
                "Wallet is not connected."
            );
        }

        if (session.chainId !== CONFIG.chainId) {
            throw new Error(
                "Please switch your wallet to Polygon Mainnet."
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

        const address =
            await getConnectedAddress(provider);

        if (
            address.toLowerCase() !==
            session.address.toLowerCase()
        ) {
            throw new Error(
                "Wallet account mismatch."
            );
        }

        const browser =
            await createBrowserProvider();

        const network =
            await browser.getNetwork();

        const chainId = Number(network.chainId);

        const currentSession = readAppKitSession();

        if (
            chainId !== CONFIG.chainId ||
            !currentSession?.address ||
            currentSession.chainId !== CONFIG.chainId ||
            currentSession.address.toLowerCase() !==
                address.toLowerCase()
        ) {
            throw new Error(
                "Wallet account or network changed. Please reconnect your wallet."
            );
        }

        walletAddress = address;
        walletChainId = chainId;

        return {
            connected: true,
            address,
            chainId,
            provider
        };

    } catch (error) {
        return {
            connected: false,
            address: Wallet.getAddress() || null,
            provider: Transaction.getWalletProvider(),
            error: error?.message ||
                "Wallet connection failed."
        };
    }
}
