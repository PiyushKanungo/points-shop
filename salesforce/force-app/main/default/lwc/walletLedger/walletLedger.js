import { LightningElement, api, wire } from "lwc";
import { refreshApex } from "@salesforce/apex";
import { ShowToastEvent } from "lightning/platformShowToastEvent";
import { notifyRecordUpdateAvailable } from "lightning/uiRecordApi";
import getLedger from "@salesforce/apex/WalletLedgerController.getLedger";
import grantAdjustment from "@salesforce/apex/WalletLedgerController.grantAdjustment";

export const TYPE_OPTIONS = [
  { label: "All types", value: "" },
  { label: "Earn", value: "Earn" },
  { label: "Redeem", value: "Redeem" },
  { label: "Refund", value: "Refund" },
  { label: "Adjustment", value: "Adjustment" },
];

const COLUMNS = [
  {
    label: "Date",
    fieldName: "createdAt",
    type: "date",
    initialWidth: 170,
    typeAttributes: {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    },
  },
  { label: "Type", fieldName: "entryType", initialWidth: 110 },
  {
    label: "Points",
    fieldName: "amount",
    type: "number",
    initialWidth: 90,
    cellAttributes: { alignment: "left", class: { fieldName: "amountClass" } },
  },
  { label: "Reason", fieldName: "reason", wrapText: true },
  {
    label: "Source",
    fieldName: "sourceUrl",
    type: "url",
    initialWidth: 130,
    typeAttributes: { label: { fieldName: "sourceName" }, target: "_self" },
  },
];

/** One key per adjustment the user means to post, so a retried call posts once. */
function newRequestKey() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function errorMessage(error) {
  if (!error) {
    return "Unknown error";
  }
  if (Array.isArray(error.body)) {
    return error.body.map((e) => e.message).join(", ");
  }
  return error.body?.message || error.message || "Unknown error";
}

export default class WalletLedger extends LightningElement {
  @api recordId;

  columns = COLUMNS;
  typeOptions = TYPE_OPTIONS;
  entryType = "";

  summary;
  loadError;
  wiredLedgerResult;

  adjustAmount;
  adjustReason = "";
  saving = false;
  requestKey = newRequestKey();

  @wire(getLedger, { walletId: "$recordId", entryType: "$entryType" })
  wiredLedger(result) {
    this.wiredLedgerResult = result;
    if (result.data) {
      this.summary = result.data;
      this.loadError = undefined;
    } else if (result.error) {
      this.summary = undefined;
      this.loadError = errorMessage(result.error);
    }
  }

  get isLoading() {
    return !this.summary && !this.loadError;
  }

  get rows() {
    return (this.summary?.entries || []).map((entry) => ({
      ...entry,
      amountClass: entry.amount < 0 ? "slds-text-color_error" : "slds-text-color_success",
      sourceUrl: entry.sourceId ? `/${entry.sourceId}` : undefined,
    }));
  }

  get hasRows() {
    return this.rows.length > 0;
  }

  get canAdjust() {
    return this.summary?.canAdjust === true;
  }

  get balanceLabel() {
    return this.formatPoints(this.summary?.balance);
  }

  get earnedLabel() {
    return this.formatPoints(this.summary?.earned);
  }

  get spentLabel() {
    return this.formatPoints(this.summary?.spent);
  }

  formatPoints(value) {
    return `${Number(value || 0).toLocaleString("en-IN")} pts`;
  }

  handleTypeChange(event) {
    this.entryType = event.detail.value;
  }

  handleAmountChange(event) {
    this.adjustAmount = event.detail.value;
  }

  handleReasonChange(event) {
    this.adjustReason = event.detail.value;
  }

  async handleAdjust() {
    const inputs = [...this.template.querySelectorAll(".adjust-input")];
    const valid = inputs.reduce((ok, input) => input.reportValidity() && ok, true);
    const amount = parseInt(this.adjustAmount, 10);
    if (!valid || !amount) {
      return;
    }

    this.saving = true;
    try {
      const balance = await grantAdjustment({
        walletId: this.recordId,
        amount,
        reason: this.adjustReason.trim(),
        requestKey: this.requestKey,
      });
      this.dispatchEvent(
        new ShowToastEvent({
          title: "Adjustment posted",
          message: `New balance: ${this.formatPoints(balance)}`,
          variant: "success",
        }),
      );
      this.adjustAmount = undefined;
      this.adjustReason = "";
      this.requestKey = newRequestKey();
      await refreshApex(this.wiredLedgerResult);
      await notifyRecordUpdateAvailable([{ recordId: this.recordId }]);
    } catch (error) {
      // Keep the same request key: retrying this adjustment must not post it twice.
      this.dispatchEvent(
        new ShowToastEvent({
          title: "Adjustment not posted",
          message: errorMessage(error),
          variant: "error",
        }),
      );
    } finally {
      this.saving = false;
    }
  }
}
