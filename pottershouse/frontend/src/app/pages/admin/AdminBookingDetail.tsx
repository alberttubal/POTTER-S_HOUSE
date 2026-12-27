import React, { useEffect, useState } from "react";
import { useParams } from "react-router";
import {
  ApiError,
  BookingDTO,
  BookingWorkflowStatus,
  fetchAdminBooking,
  updateAdminBooking
} from "../../lib/api";

const WORKFLOW_STATUSES: BookingWorkflowStatus[] = [
  "new",
  "contacted",
  "confirmed",
  "paid",
  "completed",
  "cancelled"
];

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-PH", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function workflowLabel(status: BookingWorkflowStatus) {
  if (status === "new") return "New Request";
  if (status === "contacted") return "Contacted";
  if (status === "confirmed") return "Internally Confirmed";
  if (status === "paid") return "Paid";
  if (status === "completed") return "Completed";
  return "Cancelled";
}

export default function AdminBookingDetail() {
  const { id } = useParams();
  const [booking, setBooking] = useState<BookingDTO | null>(null);
  const [workflowStatus, setWorkflowStatus] = useState<BookingWorkflowStatus>("new");
  const [depositPaid, setDepositPaid] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) {
      setLoading(false);
      setBooking(null);
      return;
    }

    setLoading(true);
    setError("");
    fetchAdminBooking(id)
      .then((res) => {
        setBooking(res);
        setWorkflowStatus(res.workflow_status);
        setDepositPaid(res.deposit_paid);
      })
      .catch(() => {
        setBooking(null);
        setError("Booking not found or failed to load.");
      })
      .finally(() => setLoading(false));
  }, [id]);

  const saveWorkflow = async () => {
    if (!id || !booking) return;
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const updated = await updateAdminBooking(id, {
        workflow_status: workflowStatus,
        deposit_paid: depositPaid,
        status: workflowStatus === "cancelled" ? "cancelled" : "confirmed"
      });
      setBooking(updated);
      setWorkflowStatus(updated.workflow_status);
      setDepositPaid(updated.deposit_paid);
      setMessage("Booking workflow updated.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update booking.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="text-stone-600">Loading booking...</div>;
  if (!booking) return <div className="text-stone-600">{error || "Booking not found."}</div>;

  return (
    <div>
      <h1 className="text-2xl font-bold text-stone-900 mb-4">Booking Detail</h1>
      <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-3 text-sm">
        <div><strong>Reference:</strong> {booking.id}</div>
        <div><strong>Name:</strong> {booking.customer_name}</div>
        <div><strong>Phone:</strong> {booking.phone}</div>
        <div><strong>Email:</strong> {booking.email}</div>
        <div><strong>Event type:</strong> {booking.event_type}</div>
        <div><strong>Event:</strong> {formatDate(booking.event_date_start)} to {formatDate(booking.event_date_end)}</div>
        <div><strong>All day:</strong> {booking.event_all_day ? "Yes" : "No"}</div>
        <div><strong>Guests:</strong> {booking.guests}</div>
        <div><strong>Package ID:</strong> {booking.package_id || "-"}</div>
        <div><strong>Workflow:</strong> {workflowLabel(booking.workflow_status)}</div>
        <div><strong>Booking status:</strong> {booking.status}</div>
        <div><strong>Dietary needs:</strong> {booking.dietary_needs || "-"}</div>
        <div><strong>Notes:</strong> {booking.notes || "-"}</div>
      </div>

      <div className="mt-6 bg-white border border-stone-200 rounded-xl p-6 space-y-4">
        <label className="block text-sm font-semibold text-stone-700">
          Workflow status
          <select
            value={workflowStatus}
            onChange={(event) => setWorkflowStatus(event.target.value as BookingWorkflowStatus)}
            className="w-full mt-1 border border-stone-300 rounded px-3 py-2"
          >
            {WORKFLOW_STATUSES.map((status) => (
              <option key={status} value={status}>{workflowLabel(status)}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold text-stone-700">
          <input
            type="checkbox"
            checked={depositPaid}
            onChange={(event) => setDepositPaid(event.target.checked)}
          />
          Deposit paid
        </label>
        <button
          type="button"
          onClick={saveWorkflow}
          disabled={saving}
          className="px-4 py-2 bg-[#c83d26] text-white rounded disabled:opacity-60"
        >
          {saving ? "Saving..." : "Save Update"}
        </button>
        {message && <p className="text-sm text-green-700">{message}</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </div>
  );
}
