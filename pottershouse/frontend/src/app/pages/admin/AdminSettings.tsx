import React, { useEffect, useState } from "react";
import {
  ApiError,
  SettingDTO,
  createAdminSetting,
  fetchAdminSettings,
  updateAdminSetting
} from "../../lib/api";
import { toast } from "sonner";

const SETTING_FIELDS = [
  { key: "contact_phone", label: "Primary Phone", placeholder: "0917 123 4567" },
  { key: "contact_phone_secondary", label: "Secondary Phone", placeholder: "Optional second phone" },
  { key: "business_address", label: "Business Address", placeholder: "Business address" },
  { key: "whatsapp_number", label: "WhatsApp Number", placeholder: "639171234567" },
  { key: "facebook_url", label: "Facebook URL", placeholder: "https://facebook.com/..." },
  { key: "contact_email", label: "Contact Email", placeholder: "hello@example.com" }
] as const;

type SettingKey = (typeof SETTING_FIELDS)[number]["key"];
type SettingValues = Record<SettingKey, string>;

const EMPTY_VALUES: SettingValues = {
  contact_phone: "",
  contact_phone_secondary: "",
  business_address: "",
  whatsapp_number: "",
  facebook_url: "",
  contact_email: ""
};

function toStringValue(value: unknown) {
  return typeof value === "string" ? value : "";
}

export default function AdminSettings() {
  const [rows, setRows] = useState<SettingDTO[]>([]);
  const [values, setValues] = useState<SettingValues>(EMPTY_VALUES);

  const load = async () => {
    const data = await fetchAdminSettings();
    const list = Array.isArray(data) ? data : [];
    setRows(list);

    const nextValues = { ...EMPTY_VALUES };
    SETTING_FIELDS.forEach(({ key }) => {
      const row = list.find((item) => item.key === key);
      nextValues[key] = row ? toStringValue(row.value) : "";
    });
    setValues(nextValues);
  };

  useEffect(() => {
    load().catch(() => {
      setRows([]);
      setValues(EMPTY_VALUES);
    });
  }, []);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      for (const { key } of SETTING_FIELDS) {
        const row = rows.find((item) => item.key === key);
        const value = values[key].trim();
        if (row) {
          await updateAdminSetting(row.id, { value });
        } else {
          await createAdminSetting({ key, value });
        }
      }
      await load();
      toast.success("Settings saved.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Action failed.");
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-stone-900 mb-4">Settings</h1>
      <form onSubmit={onSubmit} className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
        {SETTING_FIELDS.map(({ key, label, placeholder }) => (
          <label key={key} className="block text-sm font-medium text-stone-700">
            {label}
            <input
              className="w-full mt-1 border px-3 py-2 rounded"
              placeholder={placeholder}
              value={values[key]}
              onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))}
            />
          </label>
        ))}
        <button className="bg-[#c83d26] text-white px-4 py-2 rounded">Save</button>
      </form>
    </div>
  );
}
