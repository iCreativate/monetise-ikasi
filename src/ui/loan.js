// ═══════════════════════════════════════════════════════════════
//  BUSINESS TYCOON — Loan Modal
// ═══════════════════════════════════════════════════════════════

import { G } from '../game.js';
import { showToast } from './toast.js';
import { sfxGameOver } from '../sfx.js';
import { isAiCeoEnabled } from '../ai-ceo.js';
import { formatMoney } from '../format.js';
import { BANKRUPTCY_THRESHOLD } from '../config.js';

let initialized = false;

function ensureListeners() {
  if (initialized) return;
  initialized = true;

  const slider = document.getElementById('loan-amount-slider');
  const amountDisplay = document.getElementById('loan-amount-display');
  const interestPreview = document.getElementById('loan-interest-preview');

  if (slider) {
    slider.addEventListener('input', () => {
      const amount = parseInt(slider.value, 10);
      amountDisplay.textContent = formatMoney(amount);
      interestPreview.textContent = formatMoney(amount * G.loanInterestRate);
    });
  }

  document.getElementById('loan-take-btn')?.addEventListener('click', () => {
    const amount = parseInt(slider.value, 10);
    G.takeLoan(amount);
    hideLoanModal();
    G.gameSpeed = 1;
    showToast(`🏦 Loan of ${formatMoney(amount)} received! Repay before interest piles up.`);
  });

  document.getElementById('loan-decline-btn')?.addEventListener('click', () => {
    hideLoanModal();
    G.loanModalOpen = false;
    G.gameOver = true;
    sfxGameOver();
    showToast('💀 BANKRUPT! Your business ran out of money.');
  });
}

export function showLoanModal() {
  ensureListeners();

  const modal = document.getElementById('loan-modal');
  if (!modal) return;

  // Update display values
  document.getElementById('loan-cash').textContent = formatMoney(G.money);
  document.getElementById('loan-existing-debt').textContent = formatMoney(G.debt);
  const note = document.getElementById('loan-bankrupt-note');
  if (note) note.textContent = `Interest compounds weekly. Repay from profits or go bankrupt at ${formatMoney(BANKRUPTCY_THRESHOLD)}.`;

  const slider = document.getElementById('loan-amount-slider');
  const amountDisplay = document.getElementById('loan-amount-display');
  const interestPreview = document.getElementById('loan-interest-preview');

  // Update dynamic interest rate display
  const rateDisplay = document.getElementById('loan-rate-display');
  if (rateDisplay) rateDisplay.textContent = `${Math.round(G.loanInterestRate * 100)}% per week`;

  // Scale loan options based on current costs
  const defaultAmount = Math.max(2000, Math.ceil(G.metrics.dailyCosts * 5 / 1000) * 1000);
  slider.value = defaultAmount;
  amountDisplay.textContent = formatMoney(defaultAmount);
  interestPreview.textContent = formatMoney(defaultAmount * G.loanInterestRate);

  modal.style.display = 'flex';

  // AI CEO auto-accepts loans
  if (isAiCeoEnabled()) {
    const amount = parseInt(slider.value, 10);
    G.takeLoan(amount);
    hideLoanModal();
    G.gameSpeed = 2;
    showToast(`🤖 AI CEO took a ${formatMoney(amount)} emergency loan.`);
  }
}

function hideLoanModal() {
  const modal = document.getElementById('loan-modal');
  if (modal) modal.style.display = 'none';
}
