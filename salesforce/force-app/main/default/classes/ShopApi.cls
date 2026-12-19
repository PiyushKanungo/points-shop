/**
 * Points Shop REST API: /services/apexrest/shop/v1/...
 * Called only by the Next.js server as the integration user. Routes and JSON shapes follow the
 * design's section 4. Errors are returned as { "error": { "code", "message" } }.
 */
@RestResource(urlMapping='/shop/v1/*')
global with sharing class ShopApi {
  private static final String PREFIX = '/shop/v1/';

  /** Path segments that are followed by a record ID or key, and the placeholder each becomes. */
  private static final Map<String, String> PLACEHOLDERS = new Map<String, String>{
    'wallets' => ':walletId',
    'orders' => ':orderId',
    'notices' => ':orderId',
    'tasks' => ':taskKey'
  };

  @TestVisible
  private static Exception forceException;

  @HttpGet
  global static void doGet() {
    handle('GET');
  }

  @HttpPost
  global static void doPost() {
    handle('POST');
  }

  private static void handle(String method) {
    RestRequest req = RestContext.request;
    RestResponse res = RestContext.response;
    res.addHeader('Content-Type', 'application/json');
    try {
      if (forceException != null) {
        throw forceException;
      }
      Object body = route(method, segments(req.requestURI), req.requestBody);
      write(res, 200, body);
    } catch (ShopException e) {
      write(res, statusFor(e.code), ShopDtos.error(e.code, e.getMessage()));
    } catch (JSONException e) {
      write(
        res,
        400,
        ShopDtos.error(
          ShopException.VALIDATION,
          'The request body is not valid JSON for this endpoint.'
        )
      );
    } catch (Exception e) {
      System.debug( // NOPMD: the only record of an unexpected failure
        LoggingLevel.ERROR,
        'ShopApi ' + method + ' failed: ' + e.getMessage() + '\n' + e.getStackTraceString()
      );
      write(res, 500, ShopDtos.error(ShopException.INTERNAL, 'Something went wrong.'));
    }
  }

  @TestVisible
  private static Integer statusFor(String code) {
    switch on code {
      when 'VALIDATION' {
        return 400;
      }
      when 'UNAUTHORIZED' {
        return 401;
      }
      when 'NOT_FOUND' {
        return 404;
      }
      when 'INSUFFICIENT_POINTS', 'TASK_LIMIT_REACHED', 'INVALID_STATE' {
        return 409;
      }
      when else {
        return 500;
      }
    }
  }

  /**
   * The route a request matches, written the way the routes below are, for example
   * 'POST wallets/:walletId/checkout'.
   */
  @TestVisible
  private static String routeOf(String method, List<String> path) {
    List<String> parts = new List<String>();
    for (Integer i = 0; i < path.size(); i++) {
      String placeholder = i > 0 ? PLACEHOLDERS.get(path[i - 1]) : null;
      parts.add(placeholder == null ? path[i] : placeholder);
    }
    return method + ' ' + String.join(parts, '/');
  }

  private static Object route(String method, List<String> path, Blob body) {
    String route = routeOf(method, path);
    if (route.startsWith('GET ')) {
      return routeRead(route, path);
    }
    if (route.startsWith('POST wallets/')) {
      return routeWallet(route, path, body);
    }
    return routeService(route, path, body);
  }

  /** Read-only endpoints. */
  private static Object routeRead(String route, List<String> path) {
    switch on route {
      when 'GET catalog' {
        return CatalogService.getCatalog();
      }
      when 'GET wallets/:walletId' {
        return new Map<String, Object>{ 'wallet' => WalletService.getWallet(walletId(path)) };
      }
      when 'GET wallets/:walletId/orders' {
        return new Map<String, Object>{ 'orders' => OrderService.listOrders(walletId(path)) };
      }
      when 'GET wallets/:walletId/orders/:orderId' {
        return new Map<String, Object>{
          'order' => OrderService.getOrder(walletId(path), orderId(path, 3))
        };
      }
      when else {
        throw notFound();
      }
    }
  }

  /** Endpoints that act for the storefront itself rather than for one wallet. */
  private static Object routeService(String route, List<String> path, Blob body) {
    switch on route {
      when 'POST auth/verify' {
        ShopDtos.VerifyRequest r = (ShopDtos.VerifyRequest) parse(
          body,
          ShopDtos.VerifyRequest.class,
          false
        );
        return WalletService.verifySignIn(r.email, r.issuedAt, r.referralCode);
      }
      when 'POST limit' {
        return RateLimitService.check(
          (RateLimitService.Request) parse(body, RateLimitService.Request.class, false)
        );
      }
      when 'POST email' {
        ShopEmailService.send(
          (ShopEmailService.Request) parse(body, ShopEmailService.Request.class, false)
        );
        return new Map<String, Object>{ 'ok' => true };
      }
      when 'POST chat/guest' {
        ShopDtos.ChatRequest r = (ShopDtos.ChatRequest) parse(
          body,
          ShopDtos.ChatRequest.class,
          false
        );
        return ConciergeService.sendGuest(r.sessionId, r.text);
      }
      when 'POST notices/:orderId/claim' {
        OrderNotifier.Claim claim = OrderNotifier.claim(orderId(path, 1));
        return new Map<String, Object>{
          'due' => claim.due,
          'email' => claim.email,
          'order' => claim.shopOrder
        };
      }
      when 'POST notices/:orderId/release' {
        OrderNotifier.release(orderId(path, 1));
        return new Map<String, Object>{ 'ok' => true };
      }
      when else {
        throw notFound();
      }
    }
  }

  /** Endpoints that change one wallet. The wallet ID comes from the storefront's signed session. */
  private static Object routeWallet(String route, List<String> path, Blob body) {
    Id walletId = walletId(path);
    switch on route {
      when 'POST wallets/:walletId/chat/start' {
        return ConciergeService.start(walletId);
      }
      when 'POST wallets/:walletId/chat/message' {
        ShopDtos.ChatRequest r = (ShopDtos.ChatRequest) parse(
          body,
          ShopDtos.ChatRequest.class,
          false
        );
        return ConciergeService.send(walletId, r.chatKey, r.sessionId, r.text);
      }
      when 'POST wallets/:walletId/tasks/:taskKey' {
        ShopDtos.TaskRequest r = (ShopDtos.TaskRequest) parse(
          body,
          ShopDtos.TaskRequest.class,
          true
        );
        return EarnService.completeTask(walletId, path[3], r.evidence);
      }
      when 'POST wallets/:walletId/checkout' {
        ShopDtos.CheckoutRequest r = (ShopDtos.CheckoutRequest) parse(
          body,
          ShopDtos.CheckoutRequest.class,
          false
        );
        return CheckoutService.checkout(walletId, r.checkoutKey, r.offerings);
      }
      when 'POST wallets/:walletId/orders/:orderId/details',
        'POST wallets/:walletId/orders/:orderId/resume',
        'POST wallets/:walletId/orders/:orderId/booking',
        'POST wallets/:walletId/orders/:orderId/review' {
        return routeOrderAction(walletId, path, body);
      }
      when else {
        throw notFound();
      }
    }
  }

  /** Actions on one order of the wallet: path is wallets/:walletId/orders/:orderId/:action. */
  private static Object routeOrderAction(Id walletId, List<String> path, Blob body) {
    Id orderId = orderId(path, 3);
    switch on path[4] {
      when 'details' {
        ShopDtos.DetailsRequest r = (ShopDtos.DetailsRequest) parse(
          body,
          ShopDtos.DetailsRequest.class,
          false
        );
        return orderResponse(OrderService.saveDetails(walletId, orderId, r.question, r.resumeUrl));
      }
      when 'resume' {
        ShopDtos.ResumeRequest r = (ShopDtos.ResumeRequest) parse(
          body,
          ShopDtos.ResumeRequest.class,
          false
        );
        return orderResponse(ResumeService.save(walletId, orderId, r.pdf));
      }
      when 'booking' {
        ShopDtos.BookingRequest r = (ShopDtos.BookingRequest) parse(
          body,
          ShopDtos.BookingRequest.class,
          false
        );
        return orderResponse(
          OrderService.saveBooking(walletId, orderId, r.bookingUid, r.bookingStart)
        );
      }
      when 'review' {
        ShopDtos.ReviewRequest r = (ShopDtos.ReviewRequest) parse(
          body,
          ShopDtos.ReviewRequest.class,
          false
        );
        ShopDtos.ReviewResult result = OrderService.submitReview(
          walletId,
          orderId,
          r.rating,
          r.text
        );
        return new Map<String, Object>{
          'order' => result.orderDto,
          'pointsAwarded' => result.pointsAwarded,
          'replay' => result.replay,
          'balance' => result.balance
        };
      }
      when else {
        throw notFound();
      }
    }
  }

  private static Map<String, Object> orderResponse(Object orderDto) {
    return new Map<String, Object>{ 'order' => orderDto };
  }

  private static Id walletId(List<String> path) {
    return toId(path[1], Wallet__c.SObjectType);
  }

  private static Id orderId(List<String> path, Integer index) {
    return toId(path[index], Shop_Order__c.SObjectType);
  }

  private static ShopException notFound() {
    return new ShopException(ShopException.NOT_FOUND, 'No such endpoint.');
  }

  @TestVisible
  private static List<String> segments(String requestUri) {
    List<String> result = new List<String>();
    if (requestUri == null) {
      return result;
    }
    String path = requestUri.substringBefore('?');
    Integer start = path.indexOf(PREFIX);
    if (start < 0) {
      return result;
    }
    for (String part : path.substring(start + PREFIX.length()).split('/')) {
      if (String.isNotBlank(part)) {
        result.add(EncodingUtil.urlDecode(part, 'UTF-8'));
      }
    }
    return result;
  }

  private static Id toId(String value, Schema.SObjectType expected) {
    Id parsed;
    try {
      parsed = Id.valueOf(value);
    } catch (Exception e) {
      throw new ShopException(ShopException.NOT_FOUND, 'Record not found.');
    }
    if (parsed.getSObjectType() != expected) {
      throw new ShopException(ShopException.NOT_FOUND, 'Record not found.');
    }
    return parsed;
  }

  private static Object parse(Blob body, System.Type target, Boolean emptyAllowed) {
    String text = body == null ? '' : body.toString().trim();
    if (String.isBlank(text)) {
      if (emptyAllowed) {
        return target.newInstance();
      }
      throw new ShopException(ShopException.VALIDATION, 'A request body is required.');
    }
    Object parsed = JSON.deserializeStrict(text, target);
    if (parsed == null) {
      throw new ShopException(ShopException.VALIDATION, 'A request body is required.');
    }
    return parsed;
  }

  private static void write(RestResponse res, Integer status, Object body) {
    res.statusCode = status;
    res.responseBody = Blob.valueOf(JSON.serialize(body));
  }
}
