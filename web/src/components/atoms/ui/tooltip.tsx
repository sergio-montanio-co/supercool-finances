import * as TooltipPrimitive from '@radix-ui/react-tooltip';

// Only the provider is used. The rest of the shadcn tooltip surface was
// removed rather than kept as unreachable code; `npx shadcn add tooltip`
// brings it back if a tooltip is ever needed.
const TooltipProvider = TooltipPrimitive.Provider;

export { TooltipProvider };
