import { prisma } from "./lib/prisma.js";
import { evaluateAndPersistPayment } from "./services/payment-evaluation.js";
import { executePayment } from "./services/payment-execution.js";
async function main() {
  const user = await prisma.user.findFirst();

  if (!user) {
    throw new Error("No user found in database");
  }

  const agentA = await prisma.agent.create({
    data: {
      userId: user.id,
      name: "Intent Security Test Agent A",
      status: "ACTIVE",
      dailyLimit: 100_000,
      perTransactionLimit: 100_000,
      riskThreshold: 70,
    },
  });

  const agentB = await prisma.agent.create({
    data: {
      userId: user.id,
      name: "Intent Security Test Agent B",
      status: "ACTIVE",
      dailyLimit: 100_000,
      perTransactionLimit: 100_000,
      riskThreshold: 70,
    },
  });

  const intentA = await prisma.intentPassport.create({
    data: {
      agentId: agentA.id,
      originalRequest: "Buy headphones",
      purpose: "Buy headphones",
      category: "electronics",
      maxAmount: 5_000,
      currency: "INR",
      recurringAllowed: false,
      maxTransactions: 1,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      status: "ACTIVE",
    },
  });

  const intentB = await prisma.intentPassport.create({
    data: {
      agentId: agentB.id,
      originalRequest: "Buy headphones",
      purpose: "Buy headphones",
      category: "electronics",
      maxAmount: 5_000,
      currency: "INR",
      recurringAllowed: false,
      maxTransactions: 1,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      status: "ACTIVE",
    },
  });

  try {
    /*
     * ------------------------------------------------
     * TEST 1 — UNKNOWN INTENT ID
     * ------------------------------------------------
     */

    try {
      await evaluateAndPersistPayment(
        {
          agentId: agentA.id,
          intentId: "attacker-controlled-intent",
          merchantId: "security-test",
          merchantName: "Security Test Merchant",
          amount: 1_000,
          currency: "INR",
        },
        {
          dailyLimit: agentA.dailyLimit,
          perTransactionLimit: agentA.perTransactionLimit,
          riskThreshold: agentA.riskThreshold,
          amountSpentToday: 0,
          previousMerchants: [],
          recentTransactions: [],
        },
        {
          maxAmount: 999_999,
          currency: "INR",
          purpose: "attacker override",
          recurringAllowed: true,
          maxTransactions: 99,
          transactionsUsed: 0,
          expiresAt: new Date(Date.now() + 3600000),
        }
      );

      throw new Error("Unknown intent ID was accepted");
    } catch (error) {
      if (
        !(error instanceof Error) ||
        error.message !== "Intent Passport not found"
      ) {
        throw error;
      }
    }

    console.log("✅ Unknown Intent Passport is rejected");

    /*
     * ------------------------------------------------
     * TEST 2 — CROSS-AGENT INTENT
     * ------------------------------------------------
     */

    try {
      await evaluateAndPersistPayment(
        {
          agentId: agentA.id,
          intentId: intentB.id,
          merchantId: "security-test",
          merchantName: "Security Test Merchant",
          amount: 1_000,
          currency: "INR",
        },
        {
          dailyLimit: agentA.dailyLimit,
          perTransactionLimit: agentA.perTransactionLimit,
          riskThreshold: agentA.riskThreshold,
          amountSpentToday: 0,
          previousMerchants: [],
          recentTransactions: [],
        },
        {
          maxAmount: 999_999,
          currency: "INR",
          purpose: "attacker override",
          recurringAllowed: true,
          maxTransactions: 99,
          transactionsUsed: 0,
          expiresAt: new Date(Date.now() + 3600000),
        }
      );

      throw new Error("Cross-agent Intent Passport was accepted");
    } catch (error) {
      if (
        !(error instanceof Error) ||
        error.message !==
          "Intent Passport does not belong to this agent"
      ) {
        throw error;
      }
    }

    console.log("✅ Cross-agent Intent Passport is rejected");

    /*
     * ------------------------------------------------
     * TEST 3 — CLIENT CANNOT OVERRIDE PASSPORT
     * ------------------------------------------------
     */

    const result = await evaluateAndPersistPayment(
      {
        agentId: agentA.id,
        intentId: intentA.id,

        merchantId: "security-test",
        merchantName: "Security Test Merchant",

        // Database passport allows ₹5,000.
        // Client attempts ₹5,001.
        amount: 5_001,

        currency: "INR",

        // Database says recurring=false.
        // Client attempts recurring=true.
        recurring: true,

        // Database says "Buy headphones".
        // Client attempts to change purpose.
        purpose: "Buy laptop",
      },
      {
        dailyLimit: agentA.dailyLimit,
        perTransactionLimit: agentA.perTransactionLimit,
        riskThreshold: agentA.riskThreshold,
        amountSpentToday: 0,
        previousMerchants: [],
        recentTransactions: [],
      },

      // Attacker-controlled intent values.
      // These MUST be ignored by the backend.
      {
        maxAmount: 999_999,
        currency: "INR",
        purpose: "Buy laptop",
        category: "laptop",
        recurringAllowed: true,
        maxTransactions: 99,
        transactionsUsed: 0,
        expiresAt: new Date(Date.now() + 3600000),
      }
    );

    if (result.decision === "ALLOW") {
      throw new Error(
        "Client-supplied intent values bypassed the database Intent Passport"
      );
    }

    console.log(
      "✅ Client intent values cannot override database Intent Passport"
    );
        /*
     * ------------------------------------------------
     * TEST 4 — TRANSACTION LIMIT IS PERSISTED
     * ------------------------------------------------
     */

    const limitedIntent = await prisma.intentPassport.create({
      data: {
        agentId: agentA.id,
        originalRequest: "Buy one pair of headphones",
        purpose: "Buy headphones",
        category: "electronics",
        maxAmount: 5_000,
        currency: "INR",
        recurringAllowed: false,
        maxTransactions: 1,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
        status: "ACTIVE",
      },
    });

    const firstPayment =
      await evaluateAndPersistPayment(
        {
          agentId: agentA.id,
          intentId: limitedIntent.id,
          merchantId: "security-test",
          merchantName: "Security Test Merchant",
          amount: 1_000,
          currency: "INR",
        },
        {
          dailyLimit: agentA.dailyLimit,
          perTransactionLimit: agentA.perTransactionLimit,
          riskThreshold: agentA.riskThreshold,
          amountSpentToday: 0,
          previousMerchants: [],
          recentTransactions: [],
        },
        {
          maxAmount: 999_999,
          currency: "INR",
          purpose: "attacker override",
          recurringAllowed: true,
          maxTransactions: 99,
          transactionsUsed: 0,
          expiresAt: new Date(Date.now() + 3600000),
        }
      );

    if (firstPayment.decision !== "ALLOW") {
      throw new Error(
        `First payment should be ALLOW, got ${firstPayment.decision}`
      );
    }

    /*
     * The first evaluation creates a PaymentIntent,
     * but has not executed it yet.
     *
     * Therefore the passport should still have
     * transactionsUsed = 0.
     */

    const secondPayment =
      await evaluateAndPersistPayment(
        {
          agentId: agentA.id,
          intentId: limitedIntent.id,
          merchantId: "security-test",
          merchantName: "Security Test Merchant",
          amount: 1_000,
          currency: "INR",
        },
        {
          dailyLimit: agentA.dailyLimit,
          perTransactionLimit: agentA.perTransactionLimit,
          riskThreshold: agentA.riskThreshold,
          amountSpentToday: 0,
          previousMerchants: [],
          recentTransactions: [],
        },
        {
          maxAmount: 999_999,
          currency: "INR",
          purpose: "attacker override",
          recurringAllowed: true,
          maxTransactions: 99,
          transactionsUsed: 0,
          expiresAt: new Date(Date.now() + 3600000),
        }
      );

    /*
     * Both evaluations are not executed yet, so both
     * are expected to remain ALLOW.
     *
     * This confirms that usage is based on actual
     * persisted transactions, not evaluations.
     */

    if (secondPayment.decision !== "ALLOW") {
      throw new Error(
        `Unexecuted payment incorrectly consumed transaction limit: ${secondPayment.decision}`
      );
    }

    console.log(
      "✅ Unexecuted PaymentIntents do not consume transaction limit"
    );
        /*
     * ------------------------------------------------
     * TEST 5 — EXECUTED PAYMENT CONSUMES LIMIT
     * ------------------------------------------------
     */

    const executionIntent =
      await prisma.intentPassport.create({
        data: {
          agentId: agentA.id,
          originalRequest: "Buy one pair of headphones",
          purpose: "Buy headphones",
          category: "electronics",
          maxAmount: 5_000,
          currency: "INR",
          recurringAllowed: false,
          maxTransactions: 1,
          expiresAt: new Date(
            Date.now() + 30 * 60 * 1000
          ),
          status: "ACTIVE",
        },
      });

    const firstEvaluation =
      await evaluateAndPersistPayment(
        {
          agentId: agentA.id,
          intentId: executionIntent.id,
          merchantId: "security-test",
          merchantName: "Security Test Merchant",
          amount: 1_000,
          currency: "INR",
        },
        {
          dailyLimit: agentA.dailyLimit,
          perTransactionLimit:
            agentA.perTransactionLimit,
          riskThreshold: agentA.riskThreshold,
          amountSpentToday: 0,
          previousMerchants: [],
          recentTransactions: [],
        },
        {
          maxAmount: 999_999,
          currency: "INR",
          purpose: "attacker override",
          recurringAllowed: true,
          maxTransactions: 99,
          transactionsUsed: 0,
          expiresAt: new Date(
            Date.now() + 3600000
          ),
        }
      );

    if (firstEvaluation.decision !== "ALLOW") {
      throw new Error(
        `First payment should be ALLOW, got ${firstEvaluation.decision}`
      );
    }

    await executePayment(firstEvaluation.paymentIntentId);

    const secondEvaluation =
      await evaluateAndPersistPayment(
        {
          agentId: agentA.id,
          intentId: executionIntent.id,
          merchantId: "security-test",
          merchantName: "Security Test Merchant",
          amount: 1_000,
          currency: "INR",
        },
        {
          dailyLimit: agentA.dailyLimit,
          perTransactionLimit:
            agentA.perTransactionLimit,
          riskThreshold: agentA.riskThreshold,
          amountSpentToday: 0,
          previousMerchants: [],
          recentTransactions: [],
        },
        {
          maxAmount: 999_999,
          currency: "INR",
          purpose: "attacker override",
          recurringAllowed: true,
          maxTransactions: 99,
          transactionsUsed: 0,
          expiresAt: new Date(
            Date.now() + 3600000
          ),
        }
      );

    if (secondEvaluation.decision === "ALLOW") {
      throw new Error(
        "Second payment bypassed the Intent Passport transaction limit"
      );
    }

    console.log(
      "✅ Executed payment consumes Intent Passport transaction limit"
    );

    /*
     * ------------------------------------------------
     * TEST 6 — REPEATED PAYMENT NEEDS REVIEW
     *
     * The passport allows three payments, so only the
     * duplicate rule can stop the second one. The caller
     * always claims an empty payment history.
     * ------------------------------------------------
     */

    const duplicateIntent =
      await prisma.intentPassport.create({
        data: {
          agentId: agentB.id,
          originalRequest: "Pay supplier invoices",
          purpose: "Pay supplier invoices",
          maxAmount: 5_000,
          currency: "INR",
          maxTransactions: 3,
          expiresAt: new Date(
            Date.now() + 30 * 60 * 1000
          ),
        },
      });

    const evaluateInvoice = (amount: number) =>
      evaluateAndPersistPayment(
        {
          agentId: agentB.id,
          intentId: duplicateIntent.id,
          merchantId: "duplicate-test",
          amount,
          currency: "INR",
        },
        {
          dailyLimit: agentB.dailyLimit,
          perTransactionLimit:
            agentB.perTransactionLimit,
          riskThreshold: agentB.riskThreshold,
          amountSpentToday: 0,
          previousMerchants: [],
          recentTransactions: [],
        },
        {
          currency: "INR",
          purpose: "Pay supplier invoices",
          recurringAllowed: false,
          maxTransactions: 3,
          transactionsUsed: 0,
          expiresAt: duplicateIntent.expiresAt,
        }
      );

    const expectDecision = (
      name: string,
      actual: string,
      expected: string
    ) => {
      if (actual !== expected) {
        throw new Error(
          `${name}: expected ${expected}, got ${actual}`
        );
      }
    };

    const firstInvoice = await evaluateInvoice(1_000);
    expectDecision("First payment", firstInvoice.decision, "ALLOW");

    const { transactionId } = await executePayment(
      firstInvoice.paymentIntentId
    );

    const repeated = await evaluateInvoice(1_000);
    expectDecision("Repeated payment", repeated.decision, "REVIEW");

    if (
      !repeated.signals.some(
        (signal) => signal.type === "DUPLICATE_PAYMENT"
      )
    ) {
      throw new Error("Repeated payment has no DUPLICATE_PAYMENT signal");
    }

    expectDecision(
      "Different amount",
      (await evaluateInvoice(2_000)).decision,
      "ALLOW"
    );

    await prisma.transaction.update({
      where: { id: transactionId },
      data: { status: "FAILED" },
    });
    expectDecision(
      "Retry after a failed payment",
      (await evaluateInvoice(1_000)).decision,
      "ALLOW"
    );

    await prisma.transaction.update({
      where: { id: transactionId },
      data: {
        status: "CAPTURED",
        createdAt: new Date(Date.now() - 2 * 60 * 1000),
      },
    });
    expectDecision(
      "Same payment two minutes later",
      (await evaluateInvoice(1_000)).decision,
      "ALLOW"
    );

    console.log(
      "✅ Repeated payment within a minute requires review"
    );

    /*
     * ------------------------------------------------
     * TEST 7 — CALLER CANNOT RAISE SPENDING LIMITS
     *
     * The stored limits are lowered. The caller still
     * claims 100,000 for both, and that nothing was spent.
     * ------------------------------------------------
     */

    const expectLimitExceeded = async (
      name: string,
      amount: number,
      expected: boolean
    ) => {
      const result = await evaluateInvoice(amount);
      const exceeded = result.signals.some(
        (signal) => signal.type === "POLICY_VIOLATION"
      );

      if (exceeded !== expected) {
        throw new Error(
          `${name}: expected limit exceeded to be ${expected}, got ${exceeded}`
        );
      }

      expectDecision(
        name,
        result.decision,
        expected ? "REVIEW" : "ALLOW"
      );
    };

    await prisma.agent.update({
      where: { id: agentB.id },
      data: { perTransactionLimit: 3_000 },
    });
    await expectLimitExceeded("Over the payment limit", 3_001, true);
    await expectLimitExceeded("At the payment limit", 3_000, false);

    // The payment executed in test 6 already spent 1,000.
    await prisma.agent.update({
      where: { id: agentB.id },
      data: { dailyLimit: 2_500 },
    });
    await expectLimitExceeded("Over the daily limit", 1_501, true);
    await expectLimitExceeded("At the daily limit", 1_500, false);

    await prisma.transaction.update({
      where: { id: transactionId },
      data: {
        createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
      },
    });
    await expectLimitExceeded("A day later", 1_501, false);

    console.log(
      "✅ Caller cannot raise spending limits or hide past spending"
    );

    console.log("");
    console.log("====================================");
    console.log("VANGUARD INTENT PASSPORT TESTS PASSED");
    console.log("====================================");
  } finally {
    /*
     * Clean up everything created by this test.
     */


    await prisma.riskSignal.deleteMany({
      where: {
        paymentIntent: {
          agentId: {
            in: [agentA.id, agentB.id],
          },
        },
      },
    });

    await prisma.riskAssessment.deleteMany({
      where: {
        paymentIntent: {
          agentId: {
            in: [agentA.id, agentB.id],
          },
        },
      },
    });

    await prisma.transaction.deleteMany({
      where: {
        paymentIntent: {
          agentId: {
            in: [agentA.id, agentB.id],
          },
        },
      },
    });

    await prisma.paymentIntent.deleteMany({
      where: {
        agentId: {
          in: [agentA.id, agentB.id],
        },
      },
    });

    await prisma.intentPassport.deleteMany({
      where: {
        agentId: {
          in: [agentA.id, agentB.id],
        },
      },
    });

    await prisma.agent.deleteMany({
      where: {
        id: {
          in: [agentA.id, agentB.id],
        },
      },
    });
  }
}

main()
  .catch((error) => {
    console.error("❌ INTENT PASSPORT SECURITY TEST FAILED");
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
