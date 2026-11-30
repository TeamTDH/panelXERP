"use client";

import { useTranslations } from "next-intl";
import React, { useMemo, useState } from "react";

import { DateInput } from "@/kernel/core/components/ui/DateInput";
import { FormControl } from "@/kernel/core/components/ui/FormControl";
import { FormInput } from "@/kernel/core/components/ui/FormInput";
import { FormSelect } from "@/kernel/core/components/ui/FormSelect";
import { FormTextArea } from "@/kernel/core/components/ui/FormTextArea";

import { useCustomerContacts } from "@plugins/crm/contact/hooks/api/useContact";
import {
  useCustomerProjectOptions,
  useProjectSearchOptions,
} from "@plugins/sales/request/hooks/api/useRequest";

import { RequestCustomerPicker } from "./RequestCustomerPicker";

import type { RequestFormInput } from "@plugins/sales/request/schemas/request.schema";
import type { ProjectSearchOption } from "@plugins/sales/request/services/request.service";
import type { RequestDetail } from "@plugins/sales/request/types";
import type { UseFormReturn } from "react-hook-form";

interface RequestFormFieldsProps {
  form: UseFormReturn<RequestFormInput>;
  /** The request being edited; absent when creating one. */
  request?: RequestDetail;
  /** Text of a customer chosen before the form opened, e.g. by "save and create request". */
  initialCustomerLabel?: string;
}

function customerLabel(code?: string | null, name?: string | null): string {
  return [code, name].filter(Boolean).join(" — ");
}

export function RequestFormFields({
  form,
  request,
  initialCustomerLabel = "",
}: RequestFormFieldsProps) {
  const t = useTranslations("request");
  const {
    register,
    formState: { errors },
    watch,
    setValue,
  } = form;

  // The picker's popup only loads once opened, so the chosen label is kept here.
  const [pickedLabel, setPickedLabel] = useState(initialCustomerLabel);

  const customerId = Number(watch("customerId") || 0);
  const projectId = watch("projectId") ?? "";
  const projectsQuery = useCustomerProjectOptions(customerId);
  const contactsQuery = useCustomerContacts(customerId);

  // Before a customer is chosen, the project select searches every visible project instead,
  // and picking one fills in its customer.
  const searchingProjects = !request && customerId === 0;
  const [projectSearch, setProjectSearch] = useState("");
  const projectSearchQuery = useProjectSearchOptions(
    projectSearch,
    searchingProjects,
  );
  // The chosen project stays listed whatever page the search shows, so its label never blanks.
  const [pickedProject, setPickedProject] = useState<{
    value: string;
    label: string;
  } | null>(null);

  const projectOptions = useMemo(() => {
    const options = searchingProjects
      ? projectSearchQuery.records.map((project) => ({
          value: String(project.id),
          label: `${project.code} — ${project.name} (${project.customerName ?? ""})`,
        }))
      : (projectsQuery.data ?? []).map((project) => ({
          value: String(project.id),
          label: `${project.code} — ${project.name}`,
        }));
    if (
      pickedProject &&
      pickedProject.value === projectId &&
      !options.some((option) => option.value === pickedProject.value)
    ) {
      options.unshift(pickedProject);
    }
    return options;
  }, [
    searchingProjects,
    projectSearchQuery.records,
    projectsQuery.data,
    pickedProject,
    projectId,
  ]);
  // The template belongs to the project, so it is read from whichever list holds the chosen one.
  const chosenProject = projectId
    ? [...(projectsQuery.data ?? []), ...projectSearchQuery.records].find(
        (project) => String(project.id) === projectId,
      )
    : undefined;
  const contactOptions = useMemo(
    () =>
      (contactsQuery.data?.data ?? []).map((contact) => ({
        value: String(contact.id),
        label: contact.position
          ? `${contact.name} (${contact.position})`
          : contact.name,
      })),
    [contactsQuery.data],
  );

  const selectChange =
    (field: "projectId" | "contactId") =>
    (event: React.ChangeEvent<HTMLSelectElement>) =>
      setValue(field, event.target.value, { shouldValidate: true });

  const handleProjectChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const value = event.target.value;
    setValue("projectId", value, { shouldValidate: true });
    if (!searchingProjects || !value) return;

    const project: ProjectSearchOption | undefined =
      projectSearchQuery.records.find((record) => String(record.id) === value);
    if (!project) return;
    // Kept under the label the customer's own list will show once the customer is set.
    setPickedProject({ value, label: `${project.code} — ${project.name}` });
    setPickedLabel(customerLabel(project.customerCode, project.customerName));
    setValue("customerId", String(project.customerId), {
      shouldValidate: true,
    });
    setValue("contactId", "");
  };

  return (
    <div className="grid grid-cols-1 gap-[11px] md:grid-cols-2">
      {request ? (
        // The customer is fixed once the request exists: its project and contact belong to it.
        <FormInput
          label={t("customer")}
          span2
          readOnly
          type="text"
          value={customerLabel(request.customer?.code, request.customer?.name)}
          onChange={() => {}}
        />
      ) : (
        <RequestCustomerPicker
          value={watch("customerId") ?? ""}
          displayLabel={pickedLabel}
          onChange={(customer) => {
            setPickedLabel(customerLabel(customer.code, customer.name));
            const sameCustomer = customer.id === customerId;
            setValue("customerId", String(customer.id), {
              shouldValidate: true,
            });
            // A project or contact of the previous customer is no longer a valid choice; the
            // same customer chosen again keeps both.
            if (!sameCustomer) {
              setValue("projectId", "");
              setValue("contactId", "");
              setPickedProject(null);
            }
          }}
          onClear={() => {
            setPickedLabel("");
            setValue("customerId", "", { shouldValidate: true });
            setValue("projectId", "");
            setValue("contactId", "");
            setPickedProject(null);
          }}
          error={errors.customerId?.message}
        />
      )}

      <FormSelect
        label={t("project")}
        options={projectOptions}
        value={projectId}
        onChange={handleProjectChange}
        asyncLoad={
          searchingProjects
            ? {
                onSearch: setProjectSearch,
                isLoading: projectSearchQuery.isLoading,
                hasMore: projectSearchQuery.hasMore,
                isLoadingMore: projectSearchQuery.isLoadingMore,
                onLoadMore: projectSearchQuery.loadMore,
              }
            : undefined
        }
        allowClear
        placeholder={t("placeholders.project")}
        error={errors.projectId?.message}
      />

      {chosenProject ? (
        <FormInput
          label={t("quotationTemplate")}
          span2
          readOnly
          type="text"
          value={
            chosenProject.quotationTemplateName ?? t("quotationTemplateNone")
          }
          onChange={() => {}}
        />
      ) : null}

      <FormSelect
        label={t("contact")}
        options={contactOptions}
        value={watch("contactId") ?? ""}
        onChange={selectChange("contactId")}
        disabled={customerId === 0}
        allowClear
        placeholder={t("placeholders.contact")}
        error={errors.contactId?.message}
      />

      <FormInput
        label={t("titleField")}
        span2
        required
        placeholder={t("placeholders.title")}
        error={errors.title?.message}
        {...register("title")}
      />

      <FormControl
        label={t("requestedDeliveryDate")}
        error={errors.requestedDeliveryDate?.message}
      >
        <DateInput
          value={watch("requestedDeliveryDate") ?? ""}
          onChange={(value) =>
            setValue("requestedDeliveryDate", value, { shouldValidate: true })
          }
          error={Boolean(errors.requestedDeliveryDate)}
        />
      </FormControl>

      <FormControl
        label={t("quotationDueDate")}
        error={errors.quotationDueDate?.message}
      >
        <DateInput
          value={watch("quotationDueDate") ?? ""}
          onChange={(value) =>
            setValue("quotationDueDate", value, { shouldValidate: true })
          }
          error={Boolean(errors.quotationDueDate)}
        />
      </FormControl>

      <FormTextArea
        label={t("technicalRequirements")}
        span2
        placeholder={t("placeholders.technicalRequirements")}
        error={errors.technicalRequirements?.message}
        {...register("technicalRequirements")}
      />
    </div>
  );
}
