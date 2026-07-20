"use client";

import * as CollapsiblePrimitive from "@radix-ui/react-collapsible";

/*
 * Collapsible — Radix sem estilo próprio (o consumidor estiliza; usado no
 * accordion da sidebar). O Trigger já cuida de aria-expanded e Enter/Espaço.
 */

const Collapsible = CollapsiblePrimitive.Root;
const CollapsibleTrigger = CollapsiblePrimitive.Trigger;
const CollapsibleContent = CollapsiblePrimitive.Content;

export { Collapsible, CollapsibleTrigger, CollapsibleContent };
