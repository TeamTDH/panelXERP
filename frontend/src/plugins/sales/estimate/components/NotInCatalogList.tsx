"use client";

import { useTranslations } from "next-intl";
import React, { useMemo } from "react";

import { useAuth } from "@/kernel/core/auth/AuthContext";
import { EmptyState } from "@/kernel/core/components/ui/EmptyState";
import { ErrorState } from "@/kernel/core/components/ui/ErrorState";
import { PageHeader } from "@/kernel/core/components/ui/PageHeader";
import { Table, type TableColumn } from "@/kernel/core/components/ui/Table";
import { Link } from "@/kernel/i18n/navigation";

import { ItemPermission } from "@plugins/catalog/item/permissions/item-permission.keys";
import { estimatePageRoutes } from "@plugins/sales/estimate/constants";
import { useNotInCatalogLines } from "@plugins/sales/estimate/hooks/api/useEstimate";

import type { NotInCatalogLine } from "@plugins/sales/estimate/types";

/**
 * The free-hand materials engineers typed into estimates, for purchasing to create as catalog
 * items by hand. Read-only: it links, relinks and approves nothing.
 */
export function NotInCatalogList() {
  const t = useTranslations("estimate");
  const { can } = useAuth();
  const allowed = can(ItemPermission.create);
  const { data, isLoading, isError, refetch } = useNotInCatalogLines(allowed);
  const empty = t("emptyValue");

  const columns = useMemo(() => {
    const base = { filterable: false, sortable: false } as const;
    const columns: Array<TableColumn<NotInCatalogLine>> = [
      {
        ...base,
        key: "itemName",
        mobile: { role: "title", record: true },
        header: t("bom.name"),
        render: (_, line) => (
          <span className="font-semibold text-text-primary">
            {line.itemName}
          </span>
        ),
      },
      {
        ...base,
        key: "itemBrand",
        header: t("bom.brand"),
        render: (_, line) => line.itemBrand || empty,
      },
      {
        ...base,
        key: "itemUnit",
        header: t("bom.unit"),
        render: (_, line) => line.itemUnit,
      },
      {
        ...base,
        key: "quantity",
        header: t("bom.quantity"),
        className: "text-right",
        render: (_, line) => (
          <span className="tabular-nums">{line.quantity}</span>
        ),
      },
      {
        ...base,
        key: "estimateCode",
        header: t("code"),
        render: (_, line) => (
          <Link href={estimatePageRoutes.detail(line.estimateId)}>
            {line.estimateCode}
          </Link>
        ),
      },
      {
        ...base,
        key: "requestCode",
        header: t("request"),
        render: (_, line) => line.requestCode,
      },
    ];
    return columns;
  }, [empty, t]);

  let body: React.ReactNode;
  if (!allowed) {
    body = <EmptyState icon="tag" message={t("notInCatalogList.forbidden")} />;
  } else if (isError) {
    body = (
      <ErrorState
        message={t("notInCatalogList.error")}
        onRetry={() => void refetch()}
        bordered
      />
    );
  } else if (isLoading) {
    body = null;
  } else if (!data?.length) {
    body = <EmptyState icon="tag" message={t("notInCatalogList.empty")} />;
  } else {
    body = (
      <Table columns={columns} data={data} rowKey={(line) => String(line.id)} />
    );
  }

  return (
    <>
      <PageHeader
        title={t("notInCatalogList.title")}
        description={t("notInCatalogList.description")}
      />
      <div className="p-5">{body}</div>
    </>
  );
}

export default NotInCatalogList;
