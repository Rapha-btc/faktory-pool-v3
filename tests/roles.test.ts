import { describe, expect, it } from "vitest";
import { Cl } from "@stacks/transactions";

const accounts = simnet.getAccounts();
const deployer = accounts.get("deployer")!;
const w1 = accounts.get("wallet_1")!;
const w2 = accounts.get("wallet_2")!;
const SMH8 = "SMH8FRN30ERW1SX26NJTJCKTDR3H27NRJ6W75WQE";
const call = (fn: string, args: any[], who: string) => simnet.callPublicFn("faktory-pool-v3", fn, args, who).result;
const roles = () => simnet.callReadOnlyFn("faktory-pool-v3", "get-roles", [], deployer).result;

describe("admin and fee address move by propose + confirm", () => {
  it("moves the admin only when the next address confirms", () => {
    expect(call("propose-admin", [Cl.principal(w1)], w2)).toBeErr(Cl.uint(403));
    expect(call("propose-admin", [Cl.principal(w1)], deployer)).toBeOk(Cl.tuple({ type: Cl.stringAscii("propose-admin"), from: Cl.principal(deployer), next: Cl.principal(w1) }));
    expect(call("confirm-admin", [], w2)).toBeErr(Cl.uint(410));
    // still the old admin until confirmed
    expect(call("set-gated", [Cl.bool(false)], w1)).toBeErr(Cl.uint(403));
    expect(call("confirm-admin", [], w1)).toBeOk(Cl.tuple({ type: Cl.stringAscii("confirm-admin"), admin: Cl.principal(w1) }));
    expect(call("set-gated", [Cl.bool(false)], deployer)).toBeErr(Cl.uint(403));
    expect(call("set-gated", [Cl.bool(false)], w1)).toBeOk(Cl.bool(true));
  });

  it("proposing itself cancels a proposal", () => {
    call("propose-admin", [Cl.principal(w1)], deployer);
    call("propose-admin", [Cl.principal(deployer)], deployer);
    expect(call("confirm-admin", [], w1)).toBeErr(Cl.uint(410));
  });

  it("moves the fee address only from SMH8 to a confirming address", () => {
    expect(call("propose-fee-to", [Cl.principal(w1)], deployer)).toBeErr(Cl.uint(403));
    call("propose-fee-to", [Cl.principal(w1)], SMH8);
    expect(call("confirm-fee-to", [], w1)).toBeOk(Cl.tuple({ type: Cl.stringAscii("confirm-fee-to"), "fee-to": Cl.principal(w1) }));
    expect(roles()).toBeTuple({
      admin: Cl.principal(deployer),
      "next-admin": Cl.none(),
      "fee-to": Cl.principal(w1),
      "next-fee-to": Cl.none(),
    });
  });
});
