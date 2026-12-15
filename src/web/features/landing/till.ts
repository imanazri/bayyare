// The hero till's state: which screen shows and what's in the cart. Pure, so it's unit-tested;
// the 3D screen and the keyboard buttons both dispatch these actions.
import { type CartLine, EXAMPLE_CART, type ExampleProductId } from "./content";

export type ScreenName = "till" | "qr" | "paid";
export type TillState = { screen: ScreenName; cart: readonly CartLine[] };
export type TillAction =
  | { type: "add"; id: ExampleProductId }
  | { type: "clear" }
  | { type: "showQr" }
  | { type: "cancel" }
  | { type: "pay" }
  | { type: "newSale" };

export const INITIAL_TILL: TillState = { screen: "till", cart: EXAMPLE_CART };

const MAX_QTY = 99;

export function tillReducer(state: TillState, action: TillAction): TillState {
  switch (action.type) {
    case "add": {
      if (state.screen !== "till") return state;
      const line = state.cart.find((l) => l.id === action.id);
      const cart = line
        ? state.cart.map((l) =>
            l.id === action.id ? { ...l, qty: Math.min(MAX_QTY, l.qty + 1) } : l,
          )
        : [...state.cart, { id: action.id, qty: 1 }];
      return { ...state, cart };
    }
    case "clear":
      return state.screen === "till" ? { ...state, cart: [] } : state;
    case "showQr":
      return state.screen === "till" && state.cart.length > 0 ? { ...state, screen: "qr" } : state;
    case "cancel":
      return state.screen === "qr" ? { ...state, screen: "till" } : state;
    case "pay":
      return state.screen === "qr" ? { ...state, screen: "paid" } : state;
    case "newSale":
      return state.screen === "paid" ? { screen: "till", cart: [] } : state;
  }
}
