@IsTest
private class WalletLedgerControllerTest {
  private static User adminUser(Boolean withAdjustPermission) {
    Profile p = [SELECT Id FROM Profile WHERE Name = 'System Administrator' LIMIT 1];
    String unique = String.valueOf(Crypto.getRandomInteger()).replace('-', '');
    User u = new User(
      Alias = 'ledg' + unique.left(4),
      Email = 'ledger' + unique + '@example.com',
      EmailEncodingKey = 'UTF-8',
      LastName = 'Ledger',
      LanguageLocaleKey = 'en_US',
      LocaleSidKey = 'en_US',
      ProfileId = p.Id,
      TimeZoneSidKey = 'Asia/Kolkata',
      Username = 'ledger' + unique + '@example.com.pointsshop'
    );
    // Setup objects (users, permission set assignments) cannot share a transaction with the
    // wallet inserts, so create them in their own runAs block.
    System.runAs(new User(Id = UserInfo.getUserId())) {
      insert u;
      if (withAdjustPermission) {
        PermissionSet ps = [SELECT Id FROM PermissionSet WHERE Name = 'Shop_Admin' LIMIT 1];
        insert new PermissionSetAssignment(AssigneeId = u.Id, PermissionSetId = ps.Id);
      }
    }
    return u;
  }

  private static void earn(Id walletId, Integer amount, String key) {
    LedgerService.post(
      new LedgerService.Posting(walletId, amount, LedgerService.EARN, 'Earned', key, null, null)
    );
  }

  private static void redeem(Id walletId, Integer amount, String key) {
    LedgerService.post(
      new LedgerService.Posting(walletId, -amount, LedgerService.REDEEM, 'Spent', key, null, null)
    );
  }

  @IsTest
  static void getLedgerReturnsBalanceTotalsAndNewestFirst() {
    Wallet__c wallet = TestDataFactory.createWallet('ledger@example.com', 100);
    earn(wallet.Id, 50, 'e1');
    redeem(wallet.Id, 30, 'r1');

    WalletLedgerController.Summary s = WalletLedgerController.getLedger(wallet.Id, null);

    Assert.areEqual(120, s.balance);
    Assert.areEqual(150, s.earned, 'Starting adjustment plus the earn');
    Assert.areEqual(30, s.spent);
    Assert.areEqual(3, s.entries.size());
    Assert.isFalse(s.hasMore);
    for (Integer i = 1; i < s.entries.size(); i++) {
      Assert.isTrue(
        s.entries[i - 1].createdAt >= s.entries[i].createdAt,
        'Entries are newest first'
      );
    }
  }

  @IsTest
  static void getLedgerFiltersByType() {
    Wallet__c wallet = TestDataFactory.createWallet('ledger@example.com', 100);
    earn(wallet.Id, 50, 'e1');
    redeem(wallet.Id, 30, 'r1');

    WalletLedgerController.Summary s = WalletLedgerController.getLedger(
      wallet.Id,
      LedgerService.REDEEM
    );

    Assert.areEqual(1, s.entries.size());
    Assert.areEqual(-30, s.entries[0].amount);
    Assert.areEqual(LedgerService.REDEEM, s.entries[0].entryType);
    Assert.areEqual(150, s.earned, 'Totals ignore the filter');
  }

  @IsTest
  static void getLedgerRejectsUnknownTypeAndMissingWallet() {
    Wallet__c wallet = TestDataFactory.createWallet('ledger@example.com', 0);
    try {
      WalletLedgerController.getLedger(wallet.Id, 'Bogus');
      Assert.fail('Expected an error for an unknown type');
    } catch (AuraHandledException e) {
      Assert.isTrue(e.getMessage().contains('Unknown entry type'));
    }
    try {
      WalletLedgerController.getLedger(null, null);
      Assert.fail('Expected an error for a missing wallet');
    } catch (AuraHandledException e) {
      Assert.areEqual('A wallet is required.', e.getMessage());
    }
  }

  @IsTest
  static void getLedgerCapsRows() {
    Wallet__c wallet = TestDataFactory.createWallet('ledger@example.com', 0);
    List<LedgerService.Posting> postings = new List<LedgerService.Posting>();
    for (Integer i = 0; i < WalletLedgerController.MAX_ROWS + 1; i++) {
      postings.add(
        new LedgerService.Posting(wallet.Id, 1, LedgerService.EARN, 'Bulk', 'b' + i, null, null)
      );
    }
    LedgerService.postAll(postings);

    WalletLedgerController.Summary s = WalletLedgerController.getLedger(wallet.Id, null);

    Assert.areEqual(WalletLedgerController.MAX_ROWS, s.entries.size());
    Assert.isTrue(s.hasMore);
    Assert.areEqual(WalletLedgerController.MAX_ROWS + 1, s.balance);
  }

  @IsTest
  static void canAdjustFollowsTheCustomPermission() {
    Wallet__c wallet = TestDataFactory.createWallet('ledger@example.com', 0);
    System.runAs(adminUser(true)) {
      Assert.isTrue(WalletLedgerController.getLedger(wallet.Id, null).canAdjust);
    }
    System.runAs(adminUser(false)) {
      Assert.isFalse(WalletLedgerController.hasAdjustPermission());
    }
  }

  @IsTest
  static void grantAdjustmentAddsAndDeducts() {
    Wallet__c wallet = TestDataFactory.createWallet('ledger@example.com', 100);
    System.runAs(adminUser(true)) {
      Assert.areEqual(
        150,
        WalletLedgerController.grantAdjustment(wallet.Id, 50, 'Goodwill', 'req-1')
      );
      Assert.areEqual(
        120,
        WalletLedgerController.grantAdjustment(wallet.Id, -30, 'Correction', 'req-2')
      );
    }
    Points_Ledger__c last = [
      SELECT Entry_Type__c, Reason__c
      FROM Points_Ledger__c
      WHERE Idempotency_Key__c = :('adjust:' + wallet.Id + ':req-2')
    ];
    Assert.areEqual(LedgerService.ADJUSTMENT, last.Entry_Type__c);
    Assert.areEqual('Correction', last.Reason__c);
  }

  @IsTest
  static void grantAdjustmentRetryPostsOnce() {
    Wallet__c wallet = TestDataFactory.createWallet('ledger@example.com', 0);
    System.runAs(adminUser(true)) {
      WalletLedgerController.grantAdjustment(wallet.Id, 40, 'Goodwill', 'same');
      Assert.areEqual(
        40,
        WalletLedgerController.grantAdjustment(wallet.Id, 40, 'Goodwill', 'same')
      );
    }
    Assert.areEqual(1, [SELECT COUNT() FROM Points_Ledger__c WHERE Wallet__c = :wallet.Id]);
  }

  @IsTest
  static void grantAdjustmentCannotMakeBalanceNegative() {
    Wallet__c wallet = TestDataFactory.createWallet('ledger@example.com', 20);
    System.runAs(adminUser(true)) {
      try {
        WalletLedgerController.grantAdjustment(wallet.Id, -21, 'Too much', 'neg');
        Assert.fail('Expected the deduction to be refused');
      } catch (AuraHandledException e) {
        Assert.areEqual('This deduction would make the balance negative.', e.getMessage());
      }
    }
    Assert.areEqual(20, TestDataFactory.balance(wallet.Id));
  }

  @IsTest
  static void grantAdjustmentNeedsPermission() {
    Wallet__c wallet = TestDataFactory.createWallet('ledger@example.com', 0);
    System.runAs(adminUser(false)) {
      try {
        WalletLedgerController.grantAdjustment(wallet.Id, 10, 'Goodwill', 'k');
        Assert.fail('Expected a permission error');
      } catch (AuraHandledException e) {
        Assert.areEqual('You do not have permission to adjust points.', e.getMessage());
      }
    }
    Assert.areEqual(0, TestDataFactory.balance(wallet.Id));
  }

  @IsTest
  static void grantAdjustmentValidatesInput() {
    Wallet__c wallet = TestDataFactory.createWallet('ledger@example.com', 0);
    System.runAs(adminUser(true)) {
      assertRejected(wallet.Id, 0, 'Goodwill', 'k1', 'Enter a non-zero number of points.');
      assertRejected(
        wallet.Id,
        WalletLedgerController.MAX_ADJUSTMENT + 1,
        'Goodwill',
        'k2',
        'An adjustment can be at most ' + WalletLedgerController.MAX_ADJUSTMENT + ' points.'
      );
      assertRejected(wallet.Id, 10, '  ', 'k3', 'Give a reason for the adjustment.');
      assertRejected(wallet.Id, 10, 'Goodwill', '', 'The request key is missing or too long.');
      assertRejected(null, 10, 'Goodwill', 'k4', 'A wallet is required.');
    }
    Assert.areEqual(0, TestDataFactory.balance(wallet.Id), 'No rejected adjustment was posted');
  }

  private static void assertRejected(
    Id walletId,
    Integer amount,
    String reason,
    String key,
    String expected
  ) {
    try {
      WalletLedgerController.grantAdjustment(walletId, amount, reason, key);
      Assert.fail('Expected: ' + expected);
    } catch (AuraHandledException e) {
      Assert.areEqual(expected, e.getMessage());
    }
  }
}
