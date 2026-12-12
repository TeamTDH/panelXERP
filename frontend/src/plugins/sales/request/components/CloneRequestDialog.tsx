"use client";

import { useTranslations } from "next-intl";
import React, { useState } from "react";

import { FormInput } from "@/kernel/core/components/ui/FormInput";
import { Modal } from "@/kernel/core/components/ui/Modal";
import { useRouter } from "@/kernel/i18n/navigation";

import { requestPageRoutes } from "@plugins/sales/request/constants";
import { useCloneRequest } from "@plugins/sales/request/hooks/api/useRequest";

import { RequestCustomerPicker } from "./RequestCustomerPicker";

import type { RequestDetail } from "@plugins/sales/request/types";

interface CloneRequestDialogProps {
  request: RequestDetail;
  onClose: () => void;
}

/** Mounted only while open, so every opening starts from the source request again. */
export function CloneRequestDialog({
  request,
  onClose,
}: CloneRequestDialogProps) {
  const t = useTranslations("request");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const clone = useCloneRequest();

  const [customer, setCustomer] = useState({ id: "", label: "" });
  const [title, setTitle] = useState(request.title);
  const [submitted, setSubmitted] = useState(false);

  const customerMissing = !customer.id;
  const titleMissing = !title.trim();

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={t("cloneTitle", { code: request.code })}
      submitLabel={t("cloneSubmit")}
      cancelLabel={tCommon("cancel")}
      submitDisabled={clone.isPending}
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);
        if (customerMissing || titleMissing) return;
        clone.mutate(
          {
            id: request.id,
            data: { customerId: Number(customer.id), title: title.trim() },
          },
          {
            onSuccess: (created) => {
              onClose();
              router.push(requestPageRoutes.detail(created.id));
            },
          },
        );
      }}
    >
      <p className="col-span-2 text-sm text-text-secondary">
        {t("cloneDescription")}
      </p>
      <RequestCustomerPicker
        value={customer.id}
        displayLabel={customer.label}
        onChange={(picked) =>
          setCustomer({
            id: String(picked.id),
            label: `${picked.code} — ${picked.name}`,
          })
        }
        onClear={() => setCustomer({ id: "", label: "" })}
        error={
          submitted && customerMissing ? t("cloneCustomerRequired") : undefined
        }
      />
      <FormInput
        label={t("titleField")}
        required
        span2
        maxLength={255}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        error={submitted && titleMissing ? t("cloneTitleRequired") : undefined}
      />
    </Modal>
  );
}
