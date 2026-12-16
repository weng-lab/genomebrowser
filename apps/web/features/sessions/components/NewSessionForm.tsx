"use client";

import { useState } from "react";
import { FormCard, FormCardActions } from "../../../shared/ui/FormCard";
import { SelectField } from "../../../shared/ui/SelectField";
import { TextField } from "../../../shared/ui/TextField";
import { supportedAssemblies } from "../../browser/assemblies";
import { useSession } from "../SessionProvider";
import { useCreateDisabled } from "./sessionListStyles";

/** The name a new session gets when none is entered. */
const DEFAULT_NAME = "New session";

type NewSessionFormProps = {
  id: string;
  /** Called on Cancel or Escape, to close the form. */
  onCancel: () => void;
  /** Called once creating the session has started, to close the form. */
  onCreate: () => void;
};

/**
 * A form for a new session: its name and assembly. Create opens it. Shown below what opened it,
 * in the Sessions panel or the session menu.
 */
export function NewSessionForm({ id, onCancel, onCreate }: NewSessionFormProps) {
  const create = useSession((session) => session.create);
  const disabled = useCreateDisabled();
  const [name, setName] = useState("");
  const [assembly, setAssembly] = useState(supportedAssemblies[0].id);

  const submit = () => {
    if (disabled) {
      return;
    }
    onCreate();
    // oxlint-disable-next-line typescript/no-floating-promises -- Session operations observe Effect failures and always resolve.
    void create({ name: name.trim() || DEFAULT_NAME, assembly });
  };

  return (
    <FormCard id={id} label="New session" onSubmit={submit} onCancel={onCancel}>
      <TextField
        label="Session name"
        placeholder={DEFAULT_NAME}
        value={name}
        onChange={(event) => setName(event.target.value)}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- The form opens, from the user's click, to name the session.
        autoFocus
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 200 } }}
      />
      <SelectField
        label="Assembly"
        value={assembly}
        options={supportedAssemblies.map(({ id, label }) => ({ value: id, label }))}
        onChange={setAssembly}
      />
      <FormCardActions submitLabel="Create" submitDisabled={disabled} onCancel={onCancel} />
    </FormCard>
  );
}
