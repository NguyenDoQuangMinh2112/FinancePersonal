import { describe, expect, it } from 'vitest';
import { DOMAIN_TOOL_PACKS, MAX_TOOLS_PER_TURN, routeVnIntent } from './vn-intent-router';

describe('routeVnIntent', () => {
  it('routes single-domain questions to their own pack, with or without diacritics', () => {
    expect(routeVnIntent('Hôm nay tiêu bao nhiêu?')).toEqual({
      domains: ['ledger'],
      toolNames: [...DOMAIN_TOOL_PACKS.ledger],
    });
    expect(routeVnIntent('hom nay tieu bao nhieu')).toEqual(
      routeVnIntent('Hôm nay tiêu bao nhiêu?'),
    );
    expect(routeVnIntent('Ngân sách tháng này thế nào?').domains).toEqual(['budget']);
    expect(routeVnIntent('ngan sach thang nay the nao').domains).toEqual(['budget']);
    expect(routeVnIntent('Hôm nay mình còn được tiêu bao nhiêu?').toolNames).toContain(
      'get_daily_budget_status',
    );
    // "mục tiêu" must not trigger the ledger through its word "tiêu".
    expect(routeVnIntent('Mục tiêu tiết kiệm của tôi')).toEqual({
      domains: ['goals_savings'],
      toolNames: [...DOMAIN_TOOL_PACKS.goals_savings],
    });
    expect(routeVnIntent('Sắp tới có ngày lễ gì không?').domains).toEqual(['events_holidays']);
    expect(routeVnIntent('Danh sách mua sắm ưu tiên cao').domains).toEqual(['shopping']);
    expect(routeVnIntent('Báo cáo tháng này').toolNames).toEqual([...DOMAIN_TOOL_PACKS.reports]);
    expect(routeVnIntent('So sánh với tháng trước').toolNames).toContain('compare_periods');
  });

  it('unions packs for multi-intent messages, most specific domain first', () => {
    const route = routeVnIntent('Tết này cần chuẩn bị bao nhiêu tiền?');
    expect(route.domains).toEqual(['events_holidays', 'ledger']);
    expect(route.toolNames).toHaveLength(MAX_TOOLS_PER_TURN);
    expect(route.toolNames).toEqual(
      expect.arrayContaining([...DOMAIN_TOOL_PACKS.events_holidays, ...DOMAIN_TOOL_PACKS.ledger]),
    );

    const mixed = routeVnIntent(
      'Quỹ du lịch còn thiếu bao nhiêu, còn ngân sách tháng này thì sao?',
    );
    expect(mixed.domains).toEqual(['budget', 'goals_savings', 'events_holidays']);
    expect(mixed.toolNames).toContain('get_goal_contributions');
    expect(mixed.toolNames).toContain('get_budget_status');
  });

  it('caps the advertised tools per turn', () => {
    const route = routeVnIntent(
      'Báo cáo ngân sách, tiết kiệm, sự kiện sắp tới, danh sách mua sắm và số dư tài khoản',
    );
    expect(route.domains).toEqual([
      'budget',
      'goals_savings',
      'events_holidays',
      'shopping',
      'reports',
      'ledger',
    ]);
    expect(route.toolNames).toHaveLength(MAX_TOOLS_PER_TURN);
    expect(new Set(route.toolNames).size).toBe(MAX_TOOLS_PER_TURN);
    expect(route.toolNames[0]).toBe('get_budget_status');

    // The cap drops secondary tools, never a matched domain's primary one.
    const report = routeVnIntent('Báo cáo tháng này: ngân sách, tiết kiệm và chi tiêu dịp Tết');
    expect(report.toolNames).toContain('get_monthly_report');
    expect(report.toolNames).toContain('get_spending_summary');
    expect(report.toolNames).not.toContain('estimate_purchase_impact');
  });

  it('does not confuse look-alike phrases once diacritics are stripped', () => {
    // "tiền đổ" ≠ "tiến độ", "đã mua gì" ≠ "nên mua gì", "dư bao nhiêu" ≠ "dự báo".
    for (const message of [
      'Tháng này tiền đổ xăng bao nhiêu?',
      'Hôm qua tôi đã mua gì?',
      'Tháng này còn dư bao nhiêu?',
    ]) {
      expect(routeVnIntent(message)).toEqual({
        domains: ['ledger'],
        toolNames: [...DOMAIN_TOOL_PACKS.ledger],
      });
    }
    for (const message of [
      'Còn bao lâu nữa đến lễ 30/4?',
      'Nghỉ lễ 2/9 được mấy ngày?',
      'Tháng sau có lễ nào không',
      'Tuần này có lịch gì không?',
    ]) {
      const { toolNames } = routeVnIntent(message);
      expect(toolNames).toContain('get_upcoming_holidays');
      expect(toolNames).not.toContain('propose_transaction');
    }
  });

  it('keeps the amount rules: capture proposes, amount lookups only search, estimates never propose', () => {
    expect(routeVnIntent('cà phê 30 nghìn')).toEqual({
      domains: ['ledger'],
      toolNames: ['propose_transaction'],
    });
    const capture = routeVnIntent('hôm qua ăn lẩu hết 450k').toolNames;
    expect(capture[0]).toBe('propose_transaction');
    expect(capture).toContain('get_spending_summary');

    expect(routeVnIntent('Tháng này 1 triệu tôi dùng cho việc gì?').toolNames).toEqual([
      'get_transactions',
    ]);
    expect(routeVnIntent('1 trieu dung de lam gi').toolNames).toEqual(['get_transactions']);

    const estimate = routeVnIntent('Nếu mua 5 triệu có ảnh hưởng ngân sách không?');
    expect(estimate.domains).toEqual(['budget']);
    expect(estimate.toolNames).toContain('estimate_purchase_impact');
    expect(estimate.toolNames).not.toContain('propose_transaction');
  });

  it('routes forecast and what-if questions to simulate_forecast, never to a capture', () => {
    for (const message of [
      'Dự báo số dư cuối năm',
      'du bao so du 6 thang toi',
      'Nếu tăng thu nhập 2 triệu từ tháng 4 thì cuối năm còn bao nhiêu?',
      'Giả sử mỗi tháng chi thêm 3 triệu',
      'Mô phỏng nếu lương giảm một nửa',
    ]) {
      const { domains, toolNames } = routeVnIntent(message);
      expect(domains, message).toContain('forecast');
      expect(toolNames, message).toContain('simulate_forecast');
      expect(toolNames, message).not.toContain('propose_transaction');
    }
    // A what-if purchase is both a budget-impact estimate and a forecast question.
    const purchase = routeVnIntent(
      'Nếu mua xe 20 triệu vào tháng 3 thì số dư thấp nhất còn bao nhiêu?',
    );
    expect(purchase.toolNames).toEqual(
      expect.arrayContaining(['estimate_purchase_impact', 'simulate_forecast']),
    );
    expect(purchase.toolNames).not.toContain('propose_transaction');
    expect(routeVnIntent('Tháng này còn dư bao nhiêu?').domains).not.toContain('forecast');
  });

  it('offers the annual report for whole-year questions and event detail for one event', () => {
    expect(routeVnIntent('Báo cáo cả năm nay').toolNames).toContain('get_annual_report');
    expect(routeVnIntent('Tháng nào tôi chi nhiều nhất?').toolNames).toContain('get_annual_report');
    expect(routeVnIntent('Chi phí sự kiện sinh nhật mẹ').toolNames).toContain('get_event_detail');
    // Accented "chuyến" is a trip (also when typed decomposed); "chuyển" stays a ledger transfer.
    for (const message of [
      'Chuyến Đà Lạt còn thiếu bao nhiêu?',
      'chuyến đà lạt'.normalize('NFD'),
    ]) {
      const trip = routeVnIntent(message);
      expect(trip.domains, message).toContain('events_holidays');
      expect(trip.toolNames, message).toContain('get_event_detail');
    }
    expect(routeVnIntent('Tháng này chuyển khoản bao nhiêu?').domains).toEqual(['ledger']);
  });

  it('gives greetings no tools and unrecognized messages the small default pack', () => {
    expect(routeVnIntent('xin chào')).toEqual({ domains: ['meta'], toolNames: [] });
    expect(routeVnIntent('Hello Milo')).toEqual({ domains: ['meta'], toolNames: [] });
    expect(routeVnIntent('cảm ơn nha')).toEqual({ domains: ['meta'], toolNames: [] });
    expect(routeVnIntent('zzz qqq')).toEqual({
      domains: ['general'],
      toolNames: [...DOMAIN_TOOL_PACKS.general],
    });
    expect(DOMAIN_TOOL_PACKS.general.length).toBeLessThanOrEqual(MAX_TOOLS_PER_TURN);
  });

  it('captures several priced items in one message instead of looking up the day', () => {
    const route = routeVnIntent('hôm nay tôi ăn trưa 30k, uống nước 35k, mua rau hết 23k');
    expect(route.toolNames[0]).toBe('propose_transactions');
    expect(route.toolNames).not.toContain('propose_transaction');
  });

  it('drafts calendar requests instead of capturing their amounts', () => {
    for (const message of [
      'nhắc sinh nhật mẹ 12/3 trước 1 tuần',
      'Thêm Tết Nguyên Đán 2027, nhắc trước 1 tuần',
      'đặt lịch khám răng thứ 7',
      'nhắc mình đóng tiền điện 500k ngày 5',
      'nhac toi hop luc 9h sang mai',
      'thêm Trung thu 2027',
      'thêm Giáng sinh 2027',
    ]) {
      const route = routeVnIntent(message);
      expect(route.toolNames[0]).toBe('propose_event_draft');
      expect(route.toolNames).not.toContain('propose_transaction');
      expect(route.domains).toContain('events_holidays');
    }
    for (const message of [
      'Tuần này có lịch gì không?',
      'nhắc nợ',
      'cà phê 30 nghìn',
      'xem thêm lịch sử giao dịch',
    ]) {
      expect(routeVnIntent(message).toolNames).not.toContain('propose_event_draft');
    }
    // Look-alike words once diacritics are stripped: these are expenses, not reminders.
    for (const message of [
      'vé ca nhạc tối qua 500k',
      'đóng thêm lệ phí thi 500k',
      'mua thêm lễ vật cúng rằm 300k',
      'chi thêm tết 2 triệu',
    ]) {
      const route = routeVnIntent(message);
      expect(route.toolNames).not.toContain('propose_event_draft');
      expect(route.toolNames).toContain('propose_transaction');
    }
  });
});

describe('routeVnIntent — financial overview and dated event declarations', () => {
  it('routes whole-picture financial reports to get_financial_overview, never a capture', () => {
    for (const message of [
      'báo cáo tài chính',
      'Báo cáo tài chính tháng này',
      'tình hình tài chính tháng này',
      'tổng quan thu chi',
      'bao cao tai chinh',
      'Tổng quan thu chi tháng 12',
    ]) {
      const route = routeVnIntent(message);
      expect(route.domains, message).toContain('reports');
      expect(route.toolNames, message).toContain('get_financial_overview');
      expect(route.toolNames, message).not.toContain('propose_transaction');
      expect(route.toolNames, message).not.toContain('get_transactions');
    }
  });

  it('routes a dated event declaration to propose_event, not get_upcoming_events', () => {
    for (const message of [
      'sinh nhật người yêu vào ngày 18 tháng 6 2027',
      'kỷ niệm 14/2',
      'thêm chuyến đi Đà Lạt 30/4/2027',
      'sinh nhat nguoi yeu vao ngay 18 thang 6 2027',
    ]) {
      const route = routeVnIntent(message);
      expect(route.toolNames, message).toEqual(['propose_event']);
      expect(route.domains, message).toEqual(['events_holidays']);
    }
  });

  it('lets a follow-up inherit the previous domains, and nothing else', () => {
    for (const message of [
      'còn tháng trước thì sao?',
      'con thang truoc thi sao',
      'chi tiết hơn đi',
      'thế còn ví kia?',
      'tại sao vậy?',
    ]) {
      const route = routeVnIntent(message, ['budget']);
      expect(route.domains, message).toEqual(['budget']);
      expect(route.toolNames, message).toEqual([...DOMAIN_TOOL_PACKS.budget]);
    }
    const compared = routeVnIntent('so với tuần trước?', ['goals_savings']);
    expect(compared.domains).toEqual(['reports', 'goals_savings']);
    expect(compared.toolNames).toContain('compare_periods');

    // A message with a topic of its own, a new expense, small talk and a first turn do not.
    expect(routeVnIntent('còn ngân sách thì sao?', ['shopping']).domains).toEqual(['budget']);
    expect(routeVnIntent('còn cà phê 30k', ['shopping']).domains).toEqual(['ledger']);
    expect(routeVnIntent('cảm ơn Milo', ['budget']).domains).toEqual(['meta']);
    expect(routeVnIntent('chi tiết hơn đi').domains).toEqual(['general']);
    expect(routeVnIntent('chi tiết hơn đi', ['general', 'meta', 'memory', 'x']).domains).toEqual([
      'general',
    ]);
  });

  it('caps inherited packs and still refuses unsupported writes first', () => {
    const all = ['budget', 'goals_savings', 'events_holidays', 'shopping', 'ledger'];
    expect(routeVnIntent('chi tiết hơn đi', all).toolNames).toHaveLength(MAX_TOOLS_PER_TURN);
    expect(routeVnIntent('còn khoản đó thì xoá giao dịch 45k hôm qua', ['ledger'])).toEqual({
      domains: ['general'],
      toolNames: [],
    });
  });

  it('keeps "what is coming up" questions and the D20 draft flow on their own tools', () => {
    expect(routeVnIntent('sắp tới có sự kiện gì').toolNames).not.toContain('propose_event');
    expect(routeVnIntent('nhắc sinh nhật mẹ 12/3 trước 1 tuần').toolNames[0]).toBe(
      'propose_event_draft',
    );
    // A question about an existing dated event is a lookup, not a declaration.
    expect(routeVnIntent('Lễ 30/4 đi du lịch cần bao nhiêu tiền?').toolNames).not.toContain(
      'propose_event',
    );
  });
});
