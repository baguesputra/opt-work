"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

type TabsContextValue = {
    value: string;
    onValueChange: (value: string) => void;
    orientation: "horizontal" | "vertical";
};

const TabsContext = React.createContext<TabsContextValue | null>(null);

interface TabsProps extends React.ComponentPropsWithoutRef<"div"> {
    value?: string;
    onValueChange?: (value: string) => void;
    defaultValue?: string;
    orientation?: "horizontal" | "vertical";
}

const Tabs = React.forwardRef<HTMLDivElement, TabsProps>(
    (
        {
            className,
            value,
            onValueChange,
            defaultValue = "",
            children,
            orientation = "horizontal",
            ...props
        },
        ref,
    ) => {
        const [internalValue, setInternalValue] = React.useState(defaultValue);
        const activeValue = value !== undefined ? value : internalValue;

        const handleValueChange = React.useCallback(
            (next: string) => {
                if (value === undefined) {
                    setInternalValue(next);
                }
                onValueChange?.(next);
            },
            [value, onValueChange],
        );

        return (
            <TabsContext.Provider
                value={{
                    value: activeValue,
                    onValueChange: handleValueChange,
                    orientation,
                }}
            >
                <div
                    ref={ref}
                    data-orientation={orientation}
                    className={cn(
                        "flex",
                        orientation === "vertical" ? "flex-row" : "flex-col",
                        className,
                    )}
                    {...props}
                >
                    {children}
                </div>
            </TabsContext.Provider>
        );
    },
);
Tabs.displayName = "Tabs";

interface TabsListProps extends React.ComponentPropsWithoutRef<"div"> {
    "aria-label"?: string;
}

const TabsList = React.forwardRef<HTMLDivElement, TabsListProps>(
    ({ className, children, ...props }, ref) => {
        const ctx = React.useContext(TabsContext);
        const orientation = ctx?.orientation ?? "horizontal";

        return (
            <div
                ref={ref}
                role="tablist"
                aria-orientation={orientation}
                aria-label={props["aria-label"]}
                className={cn(
                    "inline-flex h-9 items-center justify-center rounded-md border border-border bg-surface-sunken p-0.5 text-ink-muted",
                    className,
                )}
                {...props}
            >
                {children}
            </div>
        );
    },
);
TabsList.displayName = "TabsList";

interface TabsTriggerProps extends React.ComponentPropsWithoutRef<"button"> {
    value: string;
    disabled?: boolean;
}

const TabsTrigger = React.forwardRef<HTMLButtonElement, TabsTriggerProps>(
    ({ className, value, disabled, children, onClick, ...props }, ref) => {
        const ctx = React.useContext(TabsContext);
        const isActive = ctx?.value === value;

        return (
            <button
                ref={ref}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-disabled={disabled}
                disabled={disabled}
                data-state={isActive ? "active" : "inactive"}
                data-disabled={disabled ? "" : undefined}
                onClick={(event) => {
                    onClick?.(event);
                    if (!disabled && !event.defaultPrevented) {
                        ctx?.onValueChange(value);
                    }
                }}
                className={cn(
                    "inline-flex cursor-pointer items-center justify-center whitespace-nowrap rounded-[5px] px-3 py-1 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:pointer-events-none disabled:opacity-50",
                    "data-[state=active]:bg-card data-[state=active]:text-ink data-[state=active]:shadow-xs",
                    className,
                )}
                {...props}
            >
                {children}
            </button>
        );
    },
);
TabsTrigger.displayName = "TabsTrigger";

interface TabsContentProps extends React.ComponentPropsWithoutRef<"div"> {
    value: string;
    forceMount?: boolean;
}

const TabsContent = React.forwardRef<HTMLDivElement, TabsContentProps>(
    ({ className, value, forceMount, children, ...props }, ref) => {
        const ctx = React.useContext(TabsContext);
        const isActive = ctx?.value === value;
        const orientation = ctx?.orientation ?? "horizontal";

        if (!isActive && !forceMount) {
            return null;
        }

        return (
            <div
                ref={ref}
                role="tabpanel"
                hidden={!isActive}
                data-state={isActive ? "active" : "inactive"}
                data-orientation={orientation}
                className={cn(
                    "mt-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
                    className,
                )}
                {...props}
            >
                {children}
            </div>
        );
    },
);
TabsContent.displayName = "TabsContent";

export { Tabs, TabsList, TabsTrigger, TabsContent };
