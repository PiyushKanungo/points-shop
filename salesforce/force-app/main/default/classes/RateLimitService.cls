/**
 * Counts attempts per key in a time window. Expired rows are removed as new ones are counted.
 * A window starts with the key's first attempt and lasts windowMinutes.
 */
public without sharing class RateLimitService {
  public class Request {
    public String key;
    public Integer max;
    public Integer windowMinutes;
    /** True to report the allowance without counting an attempt. */
    public Boolean peek;
  }

  public class Result {
    /** Whether this attempt was counted (for a peek: whether one would be). */
    public Boolean allowed;
    /** Attempts left in the current window after this one. */
    public Integer remaining;
    /** When the current window ends; null when the key has no open window. */
    public Datetime resetsAt;
  }

  public static Result check(Request request) {
    validate(request);
    Datetime now = System.now();
    List<Rate_Limit__c> rows = lock(request.key);
    if (request.peek == true) {
      return allowanceOf(rows.isEmpty() ? null : rows[0], request.max, now);
    }
    if (rows.isEmpty()) {
      Datetime resetsAt = now.addMinutes(request.windowMinutes);
      if (insertFirst(request.key, resetsAt)) {
        return result(true, request.max - 1, resetsAt);
      }
      rows = lock(request.key); // Another request created the row first.
      if (rows.isEmpty()) {
        throw new ShopException(ShopException.INTERNAL, 'The limit could not be checked.');
      }
    }
    return countOn(rows[0], request, now);
  }

  /** Counts one attempt on the key's row, starting a new window when the old one has ended. */
  private static Result countOn(Rate_Limit__c row, Request request, Datetime now) {
    if (row.Resets_At__c <= now) {
      row.Count__c = 0;
      row.Resets_At__c = now.addMinutes(request.windowMinutes);
    }
    Integer used = ShopDtos.toInt(row.Count__c);
    if (used >= request.max) {
      return result(false, 0, row.Resets_At__c);
    }
    row.Count__c = used + 1;
    update as system row;
    return result(true, request.max - used - 1, row.Resets_At__c);
  }

  private static Result allowanceOf(Rate_Limit__c row, Integer max, Datetime now) {
    if (row == null || row.Resets_At__c <= now) {
      return result(true, max, null);
    }
    Integer used = ShopDtos.toInt(row.Count__c);
    return result(used < max, max - used, row.Resets_At__c);
  }

  private static void validate(Request request) {
    if (
      String.isBlank(request.key) ||
      request.key.length() > 64 ||
      request.max == null ||
      request.max < 1 ||
      request.windowMinutes == null ||
      request.windowMinutes < 1
    ) {
      throw new ShopException(ShopException.VALIDATION, 'key, max and windowMinutes are required.');
    }
  }

  private static Boolean insertFirst(String key, Datetime resetsAt) {
    Rate_Limit__c row = new Rate_Limit__c(Key__c = key, Count__c = 1, Resets_At__c = resetsAt);
    if (!Database.insert(row, false, AccessLevel.SYSTEM_MODE).isSuccess()) {
      return false;
    }
    removeExpired(System.now());
    return true;
  }

  private static Result result(Boolean allowed, Integer remaining, Datetime resetsAt) {
    Result result = new Result();
    result.allowed = allowed;
    result.remaining = Math.max(remaining, 0);
    result.resetsAt = resetsAt;
    return result;
  }

  private static List<Rate_Limit__c> lock(String key) {
    return [
      SELECT Id, Count__c, Resets_At__c
      FROM Rate_Limit__c
      WHERE Key__c = :key
      WITH SYSTEM_MODE
      LIMIT 1
      FOR UPDATE
    ];
  }

  private static void removeExpired(Datetime now) {
    List<Rate_Limit__c> old = [
      SELECT Id
      FROM Rate_Limit__c
      WHERE Resets_At__c < :now
      WITH SYSTEM_MODE
      LIMIT 100
    ];
    if (!old.isEmpty()) {
      Database.delete(old, false, AccessLevel.SYSTEM_MODE);
      Database.emptyRecycleBin(old);
    }
  }
}
