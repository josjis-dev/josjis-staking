
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="theme-color" content="#0c0914">

    <title>JJS Staking | JosJis</title>
    <meta name="description" content="Stake your JosJis tokens through the JosJis Web3 Ecosystem.">

    <!-- Shared CSS -->
    <link rel="stylesheet" href="../../assets/css/style.css">

    <!-- Staking Page CSS -->
    <link rel="stylesheet" href="staking.css">

    <!-- Shared Header, Footer & Components -->
    <script src="../../assets/js/header.js" defer></script>
    <script type="module" src="../../assets/js/footer.js"></script>
    <script type="module" src="../../assets/js/components.js"></script>
</head>

<body>

<main class="staking-page">

    <section class="staking-hero">
        <div class="staking-label">JOSJIS WEB3 ECOSYSTEM</div>
        <h1>JJS Staking</h1>
        <p>Stake your JosJis tokens and earn JJS rewards after the selected lock period.</p>
        <a href="../../member.html" class="staking-back-link">← Back to Member Area</a>
    </section>

    <section class="staking-card">
        <div class="staking-card-heading">
            <div>
                <div class="staking-label">WALLET INFORMATION</div>
                <h2>Your Wallet</h2>
            </div>
            <span id="walletStatus" class="staking-status">Checking...</span>
        </div>

        <div id="walletAddress" class="staking-address">Not connected</div>

        <div class="staking-actions">
            <button id="connectBtn" class="staking-button" type="button">Connect Wallet</button>
            <button id="copyBtn" class="staking-button secondary" type="button" hidden>Copy Address</button>
            <a id="explorerLink" class="staking-button secondary" href="#" target="_blank" rel="noopener noreferrer" hidden>View on PolygonScan</a>
        </div>

        <p id="stakingMessage" class="staking-message">Restoring wallet session...</p>
    </section>

    <section class="staking-network">
        <div>
            <span class="network-dot"></span>
            <strong>Polygon Mainnet</strong>
        </div>
        <span>Chain ID: 137</span>
    </section>

    <section class="staking-section">
        <div class="staking-section-heading">
            <div>
                <div class="staking-label">YOUR STAKING</div>
                <h2>Staking Overview</h2>
            </div>
            <button id="refreshBtn" class="refresh-button" type="button" disabled>↻ Refresh</button>
        </div>

        <div class="staking-overview-grid">
            <article class="staking-stat-card">
                <span>Your Staked Principal</span>
                <strong id="totalStaked">--</strong>
                <small>JJS</small>
            </article>

            <article class="staking-stat-card">
                <span>Available Balance</span>
                <strong id="availableBalance">--</strong>
                <small>JJS</small>
            </article>

            <article class="staking-stat-card">
                <span>Active Positions</span>
                <strong id="activePositions">--</strong>
                <small>Positions</small>
            </article>

            <article class="staking-stat-card">
                <span>Pending Rewards</span>
                <strong id="pendingRewards">--</strong>
                <small>JJS</small>
            </article>
        </div>
    </section>

    <section class="staking-section">
        <div class="staking-section-heading">
            <div>
                <div class="staking-label">START STAKING</div>
                <h2>Stake JJS</h2>
            </div>
        </div>

        <div class="staking-card">
            <div class="staking-form-group">
                <label for="stakeAmount">Amount to Stake</label>

                <div class="staking-input-wrapper">
                    <input
                        type="number"
                        id="stakeAmount"
                        placeholder="Enter JJS amount"
                        min="0"
                        step="any"
                        inputmode="decimal"
                        disabled
                    >
                    <span>JJS</span>
                </div>

                <button type="button" id="maxBtn" class="max-button" disabled>MAX</button>
            </div>

            <div class="staking-form-group">
                <label for="stakeDuration">Lock Period</label>
                <select id="stakeDuration" class="staking-duration-select" disabled>
                    <option value="60">1 Minute</option>
                    <option value="300">5 Minutes</option>
                    <option value="86400">1 Day</option>
                    <option value="604800" selected>7 Days</option>
                    <option value="2592000">30 Days</option>
                    <option value="7776000">90 Days</option>
                    <option value="15552000">180 Days</option>
                    <option value="31536000">365 Days</option>
                </select>
            </div>

            <div class="staking-lock-info">
                <div>
                    <span>Selected Reward</span>
                    <strong id="selectedRewardRate">Loading...</strong>
                </div>
                <div>
                    <span>Estimated Reward</span>
                    <strong id="estimatedReward">0 JJS</strong>
                </div>
            </div>

            <div class="staking-notice">
                <strong>Important Information</strong>
                <p>Your JJS principal and reward can only be withdrawn or claimed after the lock period ends.</p>
                <p>Principal withdrawal and reward claim are separate transactions.</p>
                <p>Rewards are paid in existing JJS tokens. They are not newly minted.</p>
            </div>

            <button
                type="button"
                id="stakeBtn"
                class="staking-button full-width"
                disabled
            >Connect Wallet to Stake</button>

            <p id="stakeMessage" class="staking-message">Connect your wallet to start staking.</p>
        </div>
    </section>

    <section class="staking-section">
        <div class="staking-section-heading">
            <div>
                <div class="staking-label">YOUR POSITIONS</div>
                <h2>My Staking Positions</h2>
            </div>
        </div>

        <div id="positionsContainer" class="staking-positions">
            <div class="staking-empty-state">
                <div class="empty-icon">🔒</div>
                <h3>No Staking Positions</h3>
                <p>Your on-chain staking positions will appear here.</p>
            </div>
        </div>
    </section>

    <section class="staking-card reward-info">
        <div class="staking-label">STAKING REWARDS</div>
        <h2>JJS Reward System</h2>
        <p>Rewards are calculated from the duration configuration stored in the staking smart contract.</p>
        <p>Reward rates are fixed amounts for the selected staking period, not annual percentage yields. Rewards depend on available funded reward reserves.</p>
    </section>

    <section class="staking-note">
        <h3>About JosJis Staking</h3>
        <p>Staking uses a separate smart contract from the official JosJis token contract.</p>
        <p>Never send JJS directly to a contract address. Always use the official staking interface.</p>
        <p>Blockchain transactions require POL for network gas fees. Staked tokens are subject to the selected lock period.</p>
    </section>

    <div class="staking-footer">JosJis Web3 Ecosystem · Powered by Polygon</div>

</main>

<!-- Staking JavaScript -->
<script type="module" src="./staking.js?v=6"></script>

</body>
</html>
