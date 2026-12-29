/**
 * Project: josjis-staking
 * File: test/staking-test.js
 * Description: Read-only diagnostics for the staking application.
 * Responsibilities:
 * - Validate central configuration and staking contract reads.
 * - Inspect the existing wallet session and signer integration.
 * - Check staking position discovery and report diagnostic results.
 * Dependencies:
 * - ../modules/config.js
 * - ../modules/contracts.js
 * - ../modules/wallet.js
 * - ../modules/positions.js
 * Architecture:
 * - Runs diagnostics only after explicit user interaction.
 * - Does not request signatures or submit transactions.
 */

const elements = {
        run: document.getElementById("runBtn"),
        copy: document.getElementById("copyBtn"),
        copyOutput: document.getElementById("copyOutputBtn"),
        message: document.getElementById("message"),
        results: document.getElementById("results"),
        output: document.getElementById("output"),
        pass: document.getElementById("passCount"),
        fail: document.getElementById("failCount"),
        warning: document.getElementById("warningCount")
    };

    const report = {
        application: "josjis-staking",
        diagnosticVersion: "2.4.0",
        buildId: document.querySelector('meta[name="josjis-build"]')?.content || "unknown",
        startedAt: null,
        completedAt: null,
        durationMs: null,
        network: null,
        contractAddress: null,
        wallet: {
            connected: false,
            address: null,
            chainId: null
        },
        results: [],
        errors: [],
        positionScan: {
            status: "not-started",
            stage: null,
            currentBlock: null,
            latestBlock: null,
            scannedBlocks: 0,
            totalBlocks: 0,
            percentage: 0,
            positionCount: 0,
            message: null
        }
    };

    const TEST_TIMEOUT = 20000;
    const DURATION_TEST_TIMEOUT = 120000;
    const POSITION_TEST_TIMEOUT = 600000;
    let running = false;

    function serializeError(error) {
        return {
            name: error?.name || "Error",
            message: error?.shortMessage || error?.message || String(error),
            code: error?.code ?? null,
            reason: error?.reason ?? null,
            action: error?.action ?? null,
            data: error?.data ?? null,
            info: error?.info?.error?.message ?? null
        };
    }

    function classifyError(error) {
        const details = serializeError(error);
        const message = [
            details.message,
            details.reason,
            details.info
        ].filter(Boolean).join(" ").toLowerCase();

        if (message.includes("coalesce")) return "ETHERS_COALESCE_ERROR";
        if (message.includes("user rejected") || message.includes("user denied")) {
            return "USER_REJECTED";
        }
        if (message.includes("network") || message.includes("chain")) {
            return "NETWORK_ERROR";
        }
        if (message.includes("timeout") || message.includes("timed out")) {
            return "TIMEOUT";
        }
        if (message.includes("insufficient funds") || message.includes("balance")) {
            return "BALANCE_ERROR";
        }
        if (message.includes("execution reverted") || message.includes("revert")) {
            return "CONTRACT_REVERT";
        }
        if (
            message.includes("rpc") ||
            message.includes("provider") ||
            message.includes("request failed")
        ) {
            return "RPC_PROVIDER_ERROR";
        }
        return "GENERAL_ERROR";
    }

    function normalizeChainId(value) {
        if (value === null || value === undefined || value === "") {
            return null;
        }

        let chainId;

        if (typeof value === "number") {
            chainId = value;
        } else if (typeof value === "bigint") {
            chainId = Number(value);
        } else if (typeof value === "string") {
            const normalized = value.trim();

            if (/^0x[0-9a-f]+$/i.test(normalized)) {
                chainId = Number.parseInt(normalized, 16);
            } else if (/^\d+$/.test(normalized)) {
                chainId = Number(normalized);
            } else {
                return null;
            }
        } else {
            return null;
        }

        return Number.isSafeInteger(chainId) && chainId > 0
            ? chainId
            : null;
    }

    function updateOutput() {
        elements.output.textContent = JSON.stringify(
            report,
            (_, value) => typeof value === "bigint" ? value.toString() : value,
            2
        );
    }

    function updateSummary() {
        const count = status =>
            report.results.filter(result => result.status === status).length;

        elements.pass.textContent = count("PASS");
        elements.fail.textContent = count("FAIL");
        elements.warning.textContent = count("WARNING");
    }

    function addResult(name, status, detail = "", error = null) {
        const result = {
            name,
            status,
            detail: String(detail)
        };

        if (error) {
            result.error = serializeError(error);
            result.errorCategory = classifyError(error);

            report.errors.push({
                test: name,
                category: result.errorCategory,
                ...result.error
            });
        }

        report.results.push(result);

        const row = document.createElement("div");
        row.className = "result";

        const content = document.createElement("div");
        const title = document.createElement("div");
        title.className = "result-name";
        title.textContent = name;

        const description = document.createElement("div");
        description.className = "result-detail";
        description.textContent = detail;

        content.append(title, description);

        const badge = document.createElement("span");
        badge.className = `status ${status.toLowerCase()}`;
        badge.textContent = status;

        row.append(content, badge);
        elements.results.appendChild(row);

        updateSummary();
        updateOutput();
    }

    async function executeTest(name, callback, options = {}) {
        const timeout = options.timeout || TEST_TIMEOUT;
        let timer;

        try {
            const result = await Promise.race([
                Promise.resolve().then(callback),
                new Promise((_, reject) => {
                    timer = setTimeout(
                        () => reject(
                            new Error(`Test timed out after ${timeout} ms.`)
                        ),
                        timeout
                    );
                })
            ]);

            addResult(name, "PASS", result || "Test passed.");
            return { passed: true, value: result };

        } catch (error) {
            const category = classifyError(error);
            const message = serializeError(error).message;

            addResult(
                name,
                "FAIL",
                `${category}: ${message}`,
                error
            );

            return { passed: false, error };

        } finally {
            clearTimeout(timer);
        }
    }

    function addWarning(name, detail) {
        addResult(name, "WARNING", detail);
    }

    function validateAddress(address) {
        return (
            typeof address === "string" &&
            /^0x[a-fA-F0-9]{40}$/.test(address)
        );
    }

    function shortenAddress(address) {
        if (!validateAddress(address)) return "Invalid address";
        return `${address.slice(0, 6)}...${address.slice(-4)}`;
    }

    function formatJJS(raw) {
        const value = BigInt(raw);
        const whole = value / 10n ** 18n;
        const fraction = (value % 10n ** 18n)
            .toString()
            .padStart(18, "0")
            .slice(0, 6);

        return `${whole}.${fraction} JJS`;
    }

    async function copyText(text) {
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
            } else {
                const textarea = document.createElement("textarea");
                textarea.value = text;
                textarea.style.position = "fixed";
                textarea.style.opacity = "0";
                document.body.appendChild(textarea);
                textarea.select();

                const copied = document.execCommand("copy");
                textarea.remove();

                if (!copied) throw new Error("Copy operation failed.");
            }

            elements.message.textContent = "Report copied successfully.";

        } catch (error) {
            elements.message.textContent =
                `Unable to copy: ${error.message}`;
        }
    }

    async function runDiagnostics() {
        if (running) return;

        running = true;
        elements.run.disabled = true;
        elements.copy.disabled = true;
        elements.copyOutput.disabled = true;

        const started = Date.now();

        report.startedAt = new Date(started).toISOString();
        report.completedAt = null;
        report.durationMs = null;
        report.network = null;
        report.contractAddress = null;
        report.wallet = {
            connected: false,
            address: null,
            chainId: null
        };
        report.results = [];
        report.errors = [];
        report.positionScan = {
            status: "not-started",
            stage: null,
            currentBlock: null,
            latestBlock: null,
            scannedBlocks: 0,
            totalBlocks: 0,
            percentage: 0,
            positionCount: 0,
            message: null
        };

        elements.results.replaceChildren();
        updateSummary();
        updateOutput();
        elements.message.textContent = "Running diagnostics...";

        let configModule = null;
        let contractsModule = null;
        let walletModule = null;
        let positionsModule = null;

        try {
            const configTest = await executeTest(
                "Central configuration",
                async () => {
                    configModule = await import("../modules/config.js");

                    const { CONFIG } = configModule;

                    if (
                        !Number.isSafeInteger(Number(CONFIG.chainId)) ||
                        Number(CONFIG.chainId) <= 0 ||
                        typeof CONFIG.networkName !== "string" ||
                        !CONFIG.networkName.trim()
                    ) {
                        throw new Error(
                            "Central network configuration is invalid."
                        );
                    }

                    if (!validateAddress(CONFIG.stakingAddress)) {
                        throw new Error("Invalid staking contract address.");
                    }

                    if (!validateAddress(CONFIG.tokenAddress)) {
                        throw new Error("Invalid JJS token address.");
                    }

                    report.network = CONFIG.networkName;
                    report.contractAddress = CONFIG.stakingAddress;

                    return (
                        `Network: ${CONFIG.networkName}; ` +
                        `Chain ID: ${CONFIG.chainId}; ` +
                        "Default duration: first enabled on-chain option."
                    );
                }
            );

            if (!configTest.passed) {
                addWarning(
                    "Blockchain and wallet tests",
                    "Skipped because central configuration failed."
                );
                return;
            }

            const moduleTest = await executeTest(
                "Staking contracts module",
                async () => {
                    contractsModule = await import("../modules/contracts.js");

                    const required = [
                        "validateStakingContract",
                        "getStakingStatus",
                        "getDurationConfig",
                        "getJJSBalance",
                        "getJJSAllowance"
                    ];

                    const missing = required.filter(
                        key => typeof contractsModule[key] !== "function"
                    );

                    if (missing.length) {
                        throw new Error(`Missing exports: ${missing.join(", ")}`);
                    }

                    return "Required contract read functions are available.";
                }
            );

            await executeTest(
                "Wallet module loading",
                async () => {
                    walletModule = await import("../modules/wallet.js");

                    const required = [
                        "getWalletSession",
                        "checkWalletConnection",
                        "getWalletSigner",
                        "getSignerContracts",
                        "getConnectedAddress",
                        "initializeWalletListeners",
                        "initializeWalletProvider"
                    ];

                    const missing = required.filter(
                        key => typeof walletModule[key] !== "function"
                    );

                    if (missing.length) {
                        throw new Error(`Missing exports: ${missing.join(", ")}`);
                    }

                    return "Wallet controller functions are available.";
                }
            );

            if (!moduleTest.passed) {
                addWarning(
                    "Blockchain contract tests",
                    "Skipped because the contracts module could not load."
                );
            } else {
                const validationTest = await executeTest(
                    "Configured network RPC and contract deployment",
                    async () => {
                        const validation =
                            await contractsModule.validateStakingContract();

                        if (!validation.valid) {
                            throw new Error(
                                validation.error || "Contract validation failed."
                            );
                        }

                        if (Number(validation.chainId) !== Number(configModule.CONFIG.chainId)) {
                            throw new Error(
                                "RPC returned an unexpected chain ID."
                            );
                        }

                        return `Configured network confirmed. JJS token: ${validation.stakingTokenAddress}`;
                    }
                );

                await executeTest(
                    "Global staking status",
                    async () => {
                        const status = await contractsModule.getStakingStatus();

                        if (
                            typeof status.paused !== "boolean" ||
                            typeof status.totalStaked !== "bigint" ||
                            typeof status.availableRewards !== "bigint"
                        ) {
                            throw new Error("Invalid staking status response.");
                        }

                        return (
                            `Paused: ${status.paused}; ` +
                            `Total staked (raw): ${status.totalStaked}; ` +
                            `Available rewards (raw): ${status.availableRewards}`
                        );
                    }
                );

                await executeTest(
                    "Enabled staking durations",
                    async () => {
                        const durations =
                            await contractsModule.getEnabledDurations();

                        if (
                            !Array.isArray(durations) ||
                            durations.length === 0 ||
                            !durations[0]?.value
                        ) {
                            throw new Error(
                                "No enabled staking durations were returned."
                            );
                        }

                        const firstDuration = durations[0];
                        const configuration =
                            await contractsModule.getDurationConfig(
                                firstDuration.value
                            );

                        if (!configuration.enabled) {
                            throw new Error(
                                "The first available staking duration is disabled."
                            );
                        }

                        return (
                            `Enabled options: ${durations.length}; ` +
                            `First option: ${firstDuration.label}`
                        );
                    },
                    { timeout: DURATION_TEST_TIMEOUT }
                );

                if (!validationTest.passed) {
                    addWarning(
                        "Read-only staking data",
                        "Contract validation failed. Additional contract reads may be unreliable."
                    );
                }
            }

            if (!walletModule) {
                addWarning(
                    "Wallet diagnostics",
                    "Skipped because the wallet module could not load."
                );
            } else {
                await runWalletDiagnostics(walletModule, contractsModule, configModule);
            }

            const positionsModuleTest = await executeTest(
                "Staking positions module",
                async () => {
                    positionsModule = await import("../modules/positions.js");

                    const required = [
                        "getPositionDetails",
                        "getUserPositionIds",
                        "getUserPositions",
                        "getActivePositions",
                        "getWithdrawablePositions",
                        "getClaimablePositions",
                        "getCompletedPositions",
                        "getPositionSummary"
                    ];

                    const missing = required.filter(
                        key => typeof positionsModule[key] !== "function"
                    );

                    if (missing.length) {
                        throw new Error(`Missing exports: ${missing.join(", ")}`);
                    }

                    return "Position discovery, detail, and summary functions are available.";
                }
            );

            if (!positionsModuleTest.passed) {
                addWarning(
                    "Staking position scan",
                    "Skipped because the positions module could not load."
                );
            } else if (!walletModule) {
                addWarning(
                    "Staking position scan",
                    "Skipped because the wallet module could not load."
                );
            } else {
                await runPositionDiagnostics(
                    positionsModule,
                    walletModule,
                    configModule
                );
            }

        } catch (error) {
            addResult(
                "Unexpected diagnostic error",
                "FAIL",
                `${classifyError(error)}: ${serializeError(error).message}`,
                error
            );

        } finally {
            report.completedAt = new Date().toISOString();
            report.durationMs = Date.now() - started;

            updateSummary();
            updateOutput();

            elements.copy.disabled = false;
            elements.copyOutput.disabled = false;
            elements.run.disabled = false;

            const failures = report.results.filter(
                item => item.status === "FAIL"
            ).length;

            const warnings = report.results.filter(
                item => item.status === "WARNING"
            ).length;

            elements.message.textContent =
                `Completed in ${report.durationMs} ms. ` +
                `${failures} failure(s), ${warnings} warning(s).`;

            running = false;
        }
    }

    async function runPositionDiagnostics(
        positionsModule,
        walletModule,
        configModule
    ) {
        const session = walletModule.getWalletSession();

        if (
            !session?.connected ||
            !validateAddress(session.walletAddress)
        ) {
            addWarning(
                "Staking position scan",
                "Skipped because no valid wallet session is connected."
            );
            return;
        }

        const walletAddress = session.walletAddress;
        const fromBlock = configModule.CONFIG.deploymentBlock;

        const onScanProgress = event => {
            const detail = event?.detail || {};

            if (
                typeof detail.walletAddress === "string" &&
                detail.walletAddress.toLowerCase() !== walletAddress.toLowerCase()
            ) {
                return;
            }

            report.positionScan = {
                status: detail.status || report.positionScan.status,
                stage: detail.stage || report.positionScan.stage,
                currentBlock: Number.isSafeInteger(detail.currentBlock)
                    ? detail.currentBlock
                    : report.positionScan.currentBlock,
                latestBlock: Number.isSafeInteger(detail.latestBlock)
                    ? detail.latestBlock
                    : report.positionScan.latestBlock,
                scannedBlocks: Number.isSafeInteger(detail.scannedBlocks)
                    ? detail.scannedBlocks
                    : report.positionScan.scannedBlocks,
                totalBlocks: Number.isSafeInteger(detail.totalBlocks)
                    ? detail.totalBlocks
                    : report.positionScan.totalBlocks,
                percentage: Number.isFinite(detail.percentage)
                    ? detail.percentage
                    : report.positionScan.percentage,
                positionCount: Number.isSafeInteger(detail.positionCount)
                    ? detail.positionCount
                    : report.positionScan.positionCount,
                message: detail.message || null
            };

            elements.message.textContent =
                detail.message ||
                (detail.stage === "event-scan"
                    ? `Scanning staking events: ${report.positionScan.percentage}%`
                    : detail.stage === "position-details"
                        ? `Loading position details: ${detail.completed || 0}/${detail.total || 0}`
                        : "Loading staking positions...");

            updateOutput();
        };

        window.addEventListener(
            "josjis:staking-position-scan",
            onScanProgress
        );

        try {
            await executeTest(
                "Staking position discovery and summary",
                async () => {
                    const summary = await positionsModule.getPositionSummary(
                        walletAddress,
                        fromBlock
                    );

                    if (
                        !summary ||
                        !Array.isArray(summary.positions) ||
                        typeof summary.totalStaked !== "bigint" ||
                        typeof summary.totalRewards !== "bigint" ||
                        !Number.isSafeInteger(summary.totalPositions)
                    ) {
                        throw new Error(
                            "Position summary contains invalid data."
                        );
                    }

                    if (summary.totalPositions !== summary.positions.length) {
                        throw new Error(
                            "Position count does not match the returned position list."
                        );
                    }

                    for (const position of summary.positions) {
                        if (
                            typeof position.id !== "string" ||
                            !/^\d+$/.test(position.id) ||
                            !validateAddress(position.user) ||
                            typeof position.amount !== "bigint" ||
                            typeof position.reward !== "bigint" ||
                            typeof position.principalWithdrawn !== "boolean" ||
                            typeof position.rewardClaimed !== "boolean"
                        ) {
                            throw new Error(
                                `Invalid position data for position ${position.id || "unknown"}.`
                            );
                        }

                        if (
                            position.user.toLowerCase() !== walletAddress.toLowerCase()
                        ) {
                            throw new Error(
                                `Position ${position.id} belongs to a different wallet.`
                            );
                        }
                    }

                    const active = summary.positions.filter(position =>
                        !position.principalWithdrawn ||
                        !position.rewardClaimed
                    ).length;

                    report.positionScan.positionCount =
                        summary.totalPositions;

                    return (
                        `Wallet: ${shortenAddress(walletAddress)}; ` +
                        `Loaded positions: ${summary.totalPositions}; ` +
                        `Active positions: ${active}; ` +
                        `User staked: ${formatJJS(summary.totalStaked)}; ` +
                        `Unclaimed rewards: ${formatJJS(summary.totalRewards)}`
                    );
                },
                { timeout: POSITION_TEST_TIMEOUT }
            );
        } finally {
            window.removeEventListener(
                "josjis:staking-position-scan",
                onScanProgress
            );
        }
    }

    async function runWalletDiagnostics(walletModule, contractsModule, configModule) {
        let cleanupListeners = null;

        try {
            const sessionTest = await executeTest(
                "Wallet session inspection",
                async () => {
                    const session = walletModule.getWalletSession();

                    report.wallet.connected = Boolean(session.connected);

                    if (!session.connected) {
                        return "No connected wallet session detected.";
                    }

                    report.wallet.address = session.walletAddress;
                    report.wallet.chainId = session.walletChainId;

                    if (!validateAddress(session.walletAddress)) {
                        throw new Error(
                            "Wallet session contains an invalid address."
                        );
                    }

                    return (
                        `Connected: ${shortenAddress(session.walletAddress)}; ` +
                        `Chain ID: ${session.walletChainId}`
                    );
                }
            );

            if (!sessionTest.passed) return;

            const session = walletModule.getWalletSession();

            if (!session?.connected) {
                addWarning(
                    "Wallet provider and signer tests",
                    "Wallet is not connected. Connect it on the staking page, then run diagnostics again."
                );
                return;
            }

            const providerTest = await executeTest(
                "Wallet provider initialization",
                async () => {
                    cleanupListeners = walletModule.initializeWalletListeners();

                    const provider =
                        await walletModule.initializeWalletProvider();

                    if (!provider || typeof provider.request !== "function") {
                        throw new Error(
                            "AppKit did not provide a valid EIP-1193 provider."
                        );
                    }

                    const chainId = await provider.request({
                        method: "eth_chainId"
                    });

                    const normalizedChainId = normalizeChainId(chainId);

                    if (normalizedChainId === null) {
                        throw new Error(
                            `Provider returned an invalid Chain ID: ${String(chainId)}.`
                        );
                    }

                    if (normalizedChainId !== Number(configModule.CONFIG.chainId)) {
                        throw new Error(
                            `Expected configured network, received ${normalizedChainId}.`
                        );
                    }

                    return `AppKit provider initialized. Chain ID: ${normalizedChainId}`;
                }
            );

            const connectionTest = await executeTest(
                "Wallet connection validation",
                async () => {
                    const result =
                        await walletModule.checkWalletConnection();

                    if (!result.connected) {
                        throw new Error(
                            result.error || "Wallet connection validation failed."
                        );
                    }

                    if (Number(result.chainId) !== Number(configModule.CONFIG.chainId)) {
                        throw new Error(
                            `Expected configured network, received ${result.chainId}.`
                        );
                    }

                    if (
                        result.address.toLowerCase() !==
                        session.walletAddress.toLowerCase()
                    ) {
                        throw new Error(
                            "Connected address does not match the AppKit session."
                        );
                    }

                    return (
                        `Wallet: ${shortenAddress(result.address)}; ` +
                        `Chain ID: ${result.chainId}`
                    );
                }
            );

            if (!providerTest.passed || !connectionTest.passed) {
                addWarning(
                    "Signer and wallet balance tests",
                    "Skipped because provider initialization or wallet validation failed."
                );
                return;
            }

            await executeTest(
                "Wallet connected address",
                async () => {
                    const address = await walletModule.getConnectedAddress();

                    if (
                        address.toLowerCase() !==
                        session.walletAddress.toLowerCase()
                    ) {
                        throw new Error(
                            "Provider account does not match the AppKit session."
                        );
                    }

                    return shortenAddress(address);
                }
            );

            await executeTest(
                "Wallet signer",
                async () => {
                    const signer = await walletModule.getWalletSigner();

                    if (!signer || typeof signer.getAddress !== "function") {
                        throw new Error("Wallet signer is unavailable.");
                    }

                    const signerAddress = await signer.getAddress();

                    if (
                        signerAddress.toLowerCase() !==
                        session.walletAddress.toLowerCase()
                    ) {
                        throw new Error(
                            "Signer address does not match the connected wallet."
                        );
                    }

                    return `Signer verified: ${shortenAddress(signerAddress)}`;
                }
            );

            await executeTest(
                "Signer contract initialization",
                async () => {
                    const contracts = await walletModule.getSignerContracts();

                    if (!contracts.tokenContract || !contracts.stakingContract) {
                        throw new Error(
                            "Signer contracts could not be initialized."
                        );
                    }

                    if (
                        contracts.address.toLowerCase() !==
                        session.walletAddress.toLowerCase()
                    ) {
                        throw new Error("Signer contract account mismatch.");
                    }

                    return "Token and staking contract instances initialized.";
                }
            );

            if (!contractsModule) {
                addWarning(
                    "Wallet token balance and allowance",
                    "Skipped because the contracts module is unavailable."
                );
                return;
            }

            await executeTest(
                "JJS wallet balance",
                async () => {
                    const balance = await contractsModule.getJJSBalance(
                        session.walletAddress
                    );

                    return `Balance: ${formatJJS(balance)}; Raw: ${balance}`;
                }
            );

            await executeTest(
                "JJS staking allowance",
                async () => {
                    const allowance = await contractsModule.getJJSAllowance(
                        session.walletAddress
                    );

                    return `Allowance: ${formatJJS(allowance)}; Raw: ${allowance}`;
                }
            );

        } finally {
            if (typeof cleanupListeners === "function") {
                try {
                    cleanupListeners();
                } catch (error) {
                    console.warn("Wallet listener cleanup failed:", error);
                }
            }
        }
    }

    elements.run.addEventListener("click", runDiagnostics);

    elements.copy.addEventListener("click", () => {
        copyText(JSON.stringify(report, null, 2));
    });

    elements.copyOutput.addEventListener("click", () => {
        copyText(elements.output.textContent);
    });
