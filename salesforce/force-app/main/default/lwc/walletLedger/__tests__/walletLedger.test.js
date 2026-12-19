import { createElement } from "lwc";
import WalletLedger from "c/walletLedger";
import getLedger from "@salesforce/apex/WalletLedgerController.getLedger";
import grantAdjustment from "@salesforce/apex/WalletLedgerController.grantAdjustment";
import { refreshApex } from "@salesforce/apex";

jest.mock(
  "@salesforce/apex/WalletLedgerController.getLedger",
  () => {
    const { createApexTestWireAdapter } = require("@salesforce/sfdx-lwc-jest");
    return { default: createApexTestWireAdapter(jest.fn()) };
  },
  { virtual: true },
);

jest.mock(
  "@salesforce/apex/WalletLedgerController.grantAdjustment",
  () => ({ default: jest.fn() }),
  { virtual: true },
);

jest.mock("@salesforce/apex", () => ({ refreshApex: jest.fn(() => Promise.resolve()) }), {
  virtual: true,
});

jest.mock(
  "lightning/uiRecordApi",
  () => ({ notifyRecordUpdateAvailable: jest.fn(() => Promise.resolve()) }),
  { virtual: true },
);

const WALLET_ID = "a01000000000001AAA";

const SUMMARY = {
  balance: 120,
  earned: 150,
  spent: 30,
  canAdjust: true,
  hasMore: false,
  entries: [
    {
      id: "a02000000000001AAA",
      name: "L-00002",
      createdAt: "2026-12-18T10:00:00.000Z",
      entryType: "Redeem",
      amount: -30,
      reason: "Resume review",
      sourceId: "a03000000000001AAA",
      sourceName: "O-00001",
    },
    {
      id: "a02000000000002AAA",
      name: "L-00001",
      createdAt: "2026-12-17T10:00:00.000Z",
      entryType: "Earn",
      amount: 150,
      reason: "Signed up",
      sourceId: null,
      sourceName: null,
    },
  ],
};

function flushPromises() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function mount() {
  const element = createElement("c-wallet-ledger", { is: WalletLedger });
  element.recordId = WALLET_ID;
  document.body.appendChild(element);
  return element;
}

function setInput(element, selector, value) {
  const input = element.shadowRoot.querySelector(selector);
  input.reportValidity = jest.fn(() => true);
  input.value = value;
  input.dispatchEvent(new CustomEvent("change", { detail: { value } }));
  return input;
}

describe("c-wallet-ledger", () => {
  afterEach(() => {
    while (document.body.firstChild) {
      document.body.removeChild(document.body.firstChild);
    }
    jest.clearAllMocks();
  });

  it("shows the balance, totals and one row per entry", async () => {
    const element = mount();
    getLedger.emit(SUMMARY);
    await flushPromises();

    const root = element.shadowRoot;
    expect(root.querySelector(".balance").textContent).toBe("120 pts");
    expect(root.querySelector(".earned").textContent).toBe("150 pts");
    expect(root.querySelector(".spent").textContent).toBe("30 pts");

    const table = root.querySelector("lightning-datatable");
    expect(table.data).toHaveLength(2);
    expect(table.data[0].amountClass).toBe("slds-text-color_error");
    expect(table.data[0].sourceUrl).toBe("/a03000000000001AAA");
    expect(table.data[1].amountClass).toBe("slds-text-color_success");
    expect(table.data[1].sourceUrl).toBeUndefined();
  });

  it("asks for the wallet's entries and re-queries when the type filter changes", async () => {
    const element = mount();
    getLedger.emit(SUMMARY);
    await flushPromises();
    expect(getLedger.getLastConfig()).toEqual({ walletId: WALLET_ID, entryType: "" });

    const filter = element.shadowRoot.querySelector(".type-filter");
    filter.dispatchEvent(new CustomEvent("change", { detail: { value: "Redeem" } }));
    await flushPromises();

    expect(getLedger.getLastConfig()).toEqual({ walletId: WALLET_ID, entryType: "Redeem" });
  });

  it("shows an empty state and the more-entries note when relevant", async () => {
    const element = mount();
    getLedger.emit({ ...SUMMARY, entries: [], hasMore: false });
    await flushPromises();
    expect(element.shadowRoot.querySelector(".empty")).not.toBeNull();
    expect(element.shadowRoot.querySelector("lightning-datatable")).toBeNull();

    getLedger.emit({ ...SUMMARY, hasMore: true });
    await flushPromises();
    expect(element.shadowRoot.querySelector(".more-note")).not.toBeNull();
  });

  it("shows the error when the ledger cannot be loaded", async () => {
    const element = mount();
    getLedger.error({ message: "Wallet not found." });
    await flushPromises();

    const error = element.shadowRoot.querySelector(".load-error");
    expect(error.textContent).toBe("Wallet not found.");
    expect(element.shadowRoot.querySelector(".totals")).toBeNull();
  });

  it("hides the adjustment form from users who cannot adjust", async () => {
    const element = mount();
    getLedger.emit({ ...SUMMARY, canAdjust: false });
    await flushPromises();

    expect(element.shadowRoot.querySelector(".adjust-form")).toBeNull();
  });

  it("posts an adjustment, confirms it and refreshes the ledger", async () => {
    grantAdjustment.mockResolvedValue(170);
    const element = mount();
    getLedger.emit(SUMMARY);
    await flushPromises();

    const toastHandler = jest.fn();
    element.addEventListener("lightning__showtoast", toastHandler);
    setInput(element, ".amount-input", "50");
    setInput(element, ".reason-input", "  Goodwill  ");
    element.shadowRoot.querySelector(".adjust-button").click();
    await flushPromises();

    expect(grantAdjustment).toHaveBeenCalledTimes(1);
    const params = grantAdjustment.mock.calls[0][0];
    expect(params).toMatchObject({ walletId: WALLET_ID, amount: 50, reason: "Goodwill" });
    expect(params.requestKey).toMatch(/^[a-z0-9]+-[a-z0-9]+$/);
    expect(toastHandler).toHaveBeenCalledTimes(1);
    expect(toastHandler.mock.calls[0][0].detail.variant).toBe("success");
    expect(toastHandler.mock.calls[0][0].detail.message).toBe("New balance: 170 pts");
    expect(refreshApex).toHaveBeenCalledTimes(1);
  });

  it("reuses the request key when a failed adjustment is retried", async () => {
    grantAdjustment.mockRejectedValue({
      body: { message: "This deduction would make the balance negative." },
    });
    const element = mount();
    getLedger.emit(SUMMARY);
    await flushPromises();

    const toastHandler = jest.fn();
    element.addEventListener("lightning__showtoast", toastHandler);
    setInput(element, ".amount-input", "-500");
    setInput(element, ".reason-input", "Correction");
    const button = element.shadowRoot.querySelector(".adjust-button");
    button.click();
    await flushPromises();
    button.click();
    await flushPromises();

    expect(grantAdjustment).toHaveBeenCalledTimes(2);
    expect(grantAdjustment.mock.calls[0][0].requestKey).toBe(
      grantAdjustment.mock.calls[1][0].requestKey,
    );
    expect(toastHandler.mock.calls[0][0].detail.variant).toBe("error");
    expect(toastHandler.mock.calls[0][0].detail.message).toBe(
      "This deduction would make the balance negative.",
    );
    expect(refreshApex).not.toHaveBeenCalled();
  });

  it("does not call Apex when the inputs are invalid", async () => {
    const element = mount();
    getLedger.emit(SUMMARY);
    await flushPromises();

    const amount = setInput(element, ".amount-input", "");
    amount.reportValidity = jest.fn(() => false);
    setInput(element, ".reason-input", "Goodwill");
    element.shadowRoot.querySelector(".adjust-button").click();
    await flushPromises();

    expect(grantAdjustment).not.toHaveBeenCalled();
  });
});
