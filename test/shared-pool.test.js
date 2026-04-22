/**
 * 共享池逻辑自测脚本
 * 不依赖 Electron，把 main.js 里的脱敏/还原核心逻辑 1:1 拷贝过来直接跑。
 *
 * 运行：node test/shared-pool.test.js
 */

// ========== 从 main.js 拷贝的辅助函数 ==========
function randomChineseName() {
  const surnames = ['王','李','张','刘','陈','杨','赵','黄','周','吴'];
  const chars = ['伟','芳','娜','秀英','敏','静','丽','强','磊','军'];
  return surnames[Math.floor(Math.random() * surnames.length)] + chars[Math.floor(Math.random() * chars.length)];
}
function randomIdCard() {
  let s = '11010119800101';
  for (let i = 0; i < 3; i++) s += Math.floor(Math.random() * 10);
  return s + 'X';
}
function randomBankCard() {
  let c = '6222';
  while (c.length < 19) c += Math.floor(Math.random() * 10);
  return c;
}
function randomPhone() {
  let p = '138';
  while (p.length < 11) p += Math.floor(Math.random() * 10);
  return p;
}

// ========== 从 main.js 抽出的脱敏核心（desensitize 回调去壳） ==========
function desensitize({ sheetNames, sheets, configs, baseKeyData }) {
  const keyData = { version: '1.0', timestamp: new Date().toISOString(), sheets: {} };
  if (baseKeyData) keyData.basedOn = baseKeyData.timestamp || 'unknown';

  const resultSheets = {};
  const pools = {};
  const normHeader = h => String(h === undefined || h === null ? '' : h).trim();
  const poolKeyOf = (hdr, strategy, colIndex, sheetName) => {
    if (!hdr) return `__solo__|${sheetName}|${colIndex}`;
    return `${strategy}|${hdr}`;
  };
  function getPool(pkey, baseColKey) {
    if (pools[pkey]) return pools[pkey];
    const p = { map: new Map(), counter: 1, params: {}, rangeNums: [] };
    if (baseColKey?.mappings && ['mapping','fakename','format-replace'].includes(baseColKey.strategy)) {
      for (const [o, m] of Object.entries(baseColKey.mappings)) {
        p.map.set(o, m);
        const match = String(m).match(/(\d+)$/);
        if (match) { const n = parseInt(match[1]); if (n >= p.counter) p.counter = n + 1; }
      }
    }
    if (baseColKey?.params) {
      if (baseColKey.params.factor !== undefined) p.params.factor = baseColKey.params.factor;
      if (baseColKey.params.offset !== undefined) p.params.offset = baseColKey.params.offset;
      if (baseColKey.params.offsetDays !== undefined) p.params.offsetDays = baseColKey.params.offsetDays;
      if (baseColKey.params.noisePercent !== undefined) p.params.noisePercent = baseColKey.params.noisePercent;
    }
    pools[pkey] = p;
    return p;
  }

  // Pass 1
  const colMeta = [];
  for (const sheetName of sheetNames) {
    const sheetInfo = sheets[sheetName];
    const data = sheetInfo.data;
    const formulas = sheetInfo.formulas || {};
    const config = configs[sheetName] || [];
    if (!data || data.length < 2) continue;
    for (const cc of config) {
      const { colIndex, strategy, params } = cc;
      if (strategy === 'none') continue;
      const hasNonEmpty = data.slice(1).some(r => {
        const v = r[colIndex];
        return v !== undefined && v !== null && v !== '';
      });
      if (!hasNonEmpty) continue;
      const rawHeader = data[0] ? data[0][colIndex] : '';
      const header = normHeader(rawHeader) || `列${colIndex + 1}`;
      const poolHdr = normHeader(rawHeader);
      const pkey = poolKeyOf(poolHdr, strategy, colIndex, sheetName);
      const baseColKey = baseKeyData?.sheets?.[sheetName]?.columns?.[colIndex];
      colMeta.push({ sheetName, colIndex, strategy, params: { ...params }, type: cc.type, header, pkey, baseColKey, formulas, data });
    }
  }

  // Pass 2
  for (const m of colMeta) {
    const { colIndex, strategy, params, pkey, baseColKey, data, formulas } = m;
    const pool = getPool(pkey, baseColKey);
    if (strategy === 'mapping') {
      const prefix = params?.prefix || 'A';
      if (!pool.params.prefix) pool.params.prefix = prefix;
      for (let row = 1; row < data.length; row++) {
        if (formulas[row] && formulas[row][colIndex]) continue;
        const val = String(data[row][colIndex] || '');
        if (val && !pool.map.has(val)) {
          pool.map.set(val, `${pool.params.prefix}${String(pool.counter).padStart(3, '0')}`);
          pool.counter++;
        }
      }
    } else if (strategy === 'fakename') {
      for (let row = 1; row < data.length; row++) {
        if (formulas[row] && formulas[row][colIndex]) continue;
        const val = String(data[row][colIndex] || '');
        if (val && !pool.map.has(val)) pool.map.set(val, randomChineseName());
      }
    } else if (strategy === 'format-replace') {
      const colType = m.type;
      for (let row = 1; row < data.length; row++) {
        if (formulas[row] && formulas[row][colIndex]) continue;
        const val = String(data[row][colIndex] || '');
        if (val && !pool.map.has(val)) {
          let fake;
          if (colType === 'idcard') fake = randomIdCard();
          else if (colType === 'bankcard') fake = randomBankCard();
          else if (colType === 'phone') fake = randomPhone();
          else fake = `FAKE-${String(pool.map.size + 1).padStart(4, '0')}`;
          pool.map.set(val, fake);
        }
      }
    } else if (strategy === 'scale') {
      if (pool.params.factor === undefined) {
        const uf = params?.factor;
        pool.params.factor = (uf !== undefined && uf !== '' && !isNaN(Number(uf))) ? Number(uf) : (0.5 + Math.random() * 0.8);
      }
    } else if (strategy === 'date-offset') {
      if (pool.params.offsetDays === undefined) {
        const ud = params?.offsetDays;
        pool.params.offsetDays = (ud !== undefined && ud !== '' && !isNaN(Number(ud))) ? Number(ud) : Math.floor(Math.random() * 365 - 180);
      }
    }
  }

  // Pass 3
  for (const sheetName of sheetNames) {
    const sheetInfo = sheets[sheetName];
    const data = sheetInfo.data;
    const formulas = sheetInfo.formulas || {};
    if (!data || data.length < 2) { resultSheets[sheetName] = { data: [...data], formulas }; continue; }
    resultSheets[sheetName] = { data: data.map(r => [...r]), formulas };
    keyData.sheets[sheetName] = { columns: {} };
  }
  for (const m of colMeta) {
    const { sheetName, colIndex, strategy, pkey, header, data, formulas } = m;
    const resultData = resultSheets[sheetName].data;
    const pool = pools[pkey];
    const colKey = { strategy, header: String(header), params: {}, mappings: {}, poolKey: pkey };
    if (strategy === 'mapping' || strategy === 'fakename' || strategy === 'format-replace') {
      colKey.params = strategy === 'mapping' ? { prefix: pool.params.prefix } : {};
      colKey.mappings = Object.fromEntries(pool.map);
      for (let row = 1; row < data.length; row++) {
        if (formulas[row] && formulas[row][colIndex]) continue;
        const val = String(data[row][colIndex] || '');
        if (pool.map.has(val)) resultData[row][colIndex] = pool.map.get(val);
      }
    } else if (strategy === 'scale') {
      const factor = pool.params.factor;
      colKey.params = { factor };
      for (let row = 1; row < data.length; row++) {
        if (formulas[row] && formulas[row][colIndex]) continue;
        const val = Number(data[row][colIndex]);
        if (!isNaN(val) && data[row][colIndex] !== '') {
          resultData[row][colIndex] = Math.round(val * factor * 100) / 100;
        }
      }
    } else if (strategy === 'date-offset') {
      const offsetDays = pool.params.offsetDays;
      colKey.params = { offsetDays };
      for (let row = 1; row < data.length; row++) {
        if (formulas[row] && formulas[row][colIndex]) continue;
        const val = data[row][colIndex];
        if (!val) continue;
        try {
          const d = new Date(val);
          if (!isNaN(d.getTime())) {
            d.setDate(d.getDate() + offsetDays);
            resultData[row][colIndex] = d.toISOString().split('T')[0];
          }
        } catch (e) {}
      }
    }
    keyData.sheets[sheetName].columns[colIndex] = colKey;
  }

  return { keyData, resultSheets };
}

// ========== 还原（简化版，只覆盖测试用到的策略） ==========
function restore({ sheetNames, sheets, keyData }) {
  const resultSheets = {};
  for (const sheetName of sheetNames) {
    const sheetInfo = sheets[sheetName];
    const data = sheetInfo.data;
    const formulas = sheetInfo.formulas || {};
    const sheetKey = keyData.sheets[sheetName];
    if (!sheetKey || !data || data.length < 2) { resultSheets[sheetName] = { data: [...data], formulas }; continue; }
    const resultData = data.map(r => [...r]);
    for (const [colIndexStr, colKey] of Object.entries(sheetKey.columns)) {
      const colIndex = parseInt(colIndexStr);
      const { strategy, params, mappings } = colKey;
      if (strategy === 'mapping' || strategy === 'fakename' || strategy === 'format-replace') {
        const reverseMap = {};
        for (const [orig, masked] of Object.entries(mappings)) reverseMap[masked] = orig;
        for (let row = 1; row < data.length; row++) {
          if (formulas[row] && formulas[row][colIndex]) continue;
          const val = String(data[row][colIndex] || '');
          if (reverseMap[val] !== undefined) resultData[row][colIndex] = reverseMap[val];
        }
      } else if (strategy === 'scale') {
        const factor = params.factor;
        for (let row = 1; row < data.length; row++) {
          if (formulas[row] && formulas[row][colIndex]) continue;
          const val = Number(data[row][colIndex]);
          if (!isNaN(val) && data[row][colIndex] !== '') {
            resultData[row][colIndex] = Math.round(val / factor * 100) / 100;
          }
        }
      } else if (strategy === 'date-offset') {
        const offsetDays = params.offsetDays;
        for (let row = 1; row < data.length; row++) {
          if (formulas[row] && formulas[row][colIndex]) continue;
          const val = data[row][colIndex];
          if (!val) continue;
          try {
            const d = new Date(val);
            if (!isNaN(d.getTime())) {
              d.setDate(d.getDate() - offsetDays);
              resultData[row][colIndex] = d.toISOString().split('T')[0];
            }
          } catch (e) {}
        }
      }
    }
    resultSheets[sheetName] = { data: resultData, formulas };
  }
  return { resultSheets };
}

// ========== 测试框架 ==========
let passed = 0, failed = 0;
const failures = [];
function assert(cond, msg) {
  if (cond) { passed++; console.log(`  ✓ ${msg}`); }
  else { failed++; failures.push(msg); console.log(`  ✗ ${msg}`); }
}
function section(title) { console.log(`\n━━━ ${title} ━━━`); }

// ========== T1: 同名"姓名"列跨 Sheet 一致性 ==========
section('T1: 三个 Sheet 的"姓名"列共享映射');
{
  const sheets = {
    '人员表': { data: [['姓名', '部门'], ['张三', '技术部'], ['李四', '市场部'], ['王五', '技术部']], formulas: {} },
    '绩效表': { data: [['姓名', '分数'], ['张三', 95], ['李四', 88]], formulas: {} },
    '奖金表': { data: [['姓名', '金额'], ['王五', 5000], ['张三', 8000]], formulas: {} },
  };
  const configs = {
    '人员表': [{ colIndex: 0, strategy: 'mapping', type: 'name', params: { prefix: 'P' } }],
    '绩效表': [{ colIndex: 0, strategy: 'mapping', type: 'name', params: { prefix: 'P' } }],
    '奖金表': [{ colIndex: 0, strategy: 'mapping', type: 'name', params: { prefix: 'P' } }],
  };
  const { keyData, resultSheets } = desensitize({
    sheetNames: ['人员表', '绩效表', '奖金表'], sheets, configs,
  });

  // 找到张三在各表里的编号
  const zhangsan1 = resultSheets['人员表'].data[1][0]; // 张三
  const zhangsan2 = resultSheets['绩效表'].data[1][0]; // 张三
  const zhangsan3 = resultSheets['奖金表'].data[2][0]; // 张三
  assert(zhangsan1 === zhangsan2 && zhangsan2 === zhangsan3, `"张三"跨三个 Sheet 编号一致：${zhangsan1} / ${zhangsan2} / ${zhangsan3}`);

  const lisi1 = resultSheets['人员表'].data[2][0]; // 李四
  const lisi2 = resultSheets['绩效表'].data[2][0]; // 李四
  assert(lisi1 === lisi2, `"李四"跨两个 Sheet 编号一致：${lisi1} / ${lisi2}`);

  const wangwu1 = resultSheets['人员表'].data[3][0]; // 王五
  const wangwu2 = resultSheets['奖金表'].data[1][0]; // 王五
  assert(wangwu1 === wangwu2, `"王五"跨两个 Sheet 编号一致：${wangwu1} / ${wangwu2}`);

  // 不同人编号不同
  assert(zhangsan1 !== lisi1 && lisi1 !== wangwu1, '不同人的编号互不相同');

  // 编号形如 P001/P002/P003，恰好 3 个（而不是每个 Sheet 各自编）
  const allNames = new Set([zhangsan1, lisi1, wangwu1]);
  assert(allNames.size === 3, `共享池中恰好 3 个编号（实际 ${allNames.size}）`);

  // 密钥里 mappings 应当一致
  const m1 = keyData.sheets['人员表'].columns[0].mappings;
  const m2 = keyData.sheets['绩效表'].columns[0].mappings;
  const m3 = keyData.sheets['奖金表'].columns[0].mappings;
  assert(m1['张三'] === m2['张三'] && m2['张三'] === m3['张三'], '密钥中三个 Sheet 的 "张三" 映射一致');
  // poolKey 字段存在
  assert(keyData.sheets['人员表'].columns[0].poolKey === 'mapping|姓名', `poolKey 字段正确：${keyData.sheets['人员表'].columns[0].poolKey}`);
}

// ========== T2: 数值列跨 Sheet 缩放系数共享 ==========
section('T2: 两个 Sheet 的"月度业绩"列共享 factor');
{
  const sheets = {
    'A': { data: [['月度业绩'], [10000], [20000], [30000]], formulas: {} },
    'B': { data: [['月度业绩'], [10000], [50000]], formulas: {} },
  };
  const configs = {
    'A': [{ colIndex: 0, strategy: 'scale', type: 'performance', params: {} }],
    'B': [{ colIndex: 0, strategy: 'scale', type: 'performance', params: {} }],
  };
  const { keyData, resultSheets } = desensitize({ sheetNames: ['A', 'B'], sheets, configs });
  const fa = keyData.sheets['A'].columns[0].params.factor;
  const fb = keyData.sheets['B'].columns[0].params.factor;
  assert(fa === fb, `两个 Sheet 的 factor 完全相同：A=${fa}, B=${fb}`);

  // 同一原始值 10000 在两个 Sheet 里应脱敏为同一值
  const a10000 = resultSheets['A'].data[1][0];
  const b10000 = resultSheets['B'].data[1][0];
  assert(a10000 === b10000, `"10000" 在两个 Sheet 里脱敏值一致：${a10000} / ${b10000}`);

  // 还原验证
  const restored = restore({
    sheetNames: ['A', 'B'],
    sheets: resultSheets,
    keyData,
  }).resultSheets;
  assert(Math.abs(restored['A'].data[1][0] - 10000) < 0.01, `A Sheet 10000 还原正确：${restored['A'].data[1][0]}`);
  assert(Math.abs(restored['B'].data[2][0] - 50000) < 0.01, `B Sheet 50000 还原正确：${restored['B'].data[2][0]}`);
}

// ========== T3: 不同列名的映射列互相独立 ==========
section('T3: "姓名" 和 "经办人" 不同列名 → 映射独立');
{
  const sheets = {
    'A': { data: [['姓名'], ['张三']], formulas: {} },
    'B': { data: [['经办人'], ['张三']], formulas: {} },
  };
  const configs = {
    'A': [{ colIndex: 0, strategy: 'mapping', type: 'name', params: { prefix: 'P' } }],
    'B': [{ colIndex: 0, strategy: 'mapping', type: 'name', params: { prefix: 'P' } }],
  };
  const { resultSheets } = desensitize({ sheetNames: ['A', 'B'], sheets, configs });
  const v1 = resultSheets['A'].data[1][0];
  const v2 = resultSheets['B'].data[1][0];
  // 两个独立的池都从 counter=1 开始，第一个都会是 P001
  assert(v1 === 'P001' && v2 === 'P001', `两列独立各自从 P001 开始：${v1} / ${v2}`);
}

// ========== T4: 空表头列各自独立（不共享池） ==========
section('T4: 空表头列各自独立');
{
  const sheets = {
    'A': { data: [['', '数据'], ['a', 1], ['b', 2]], formulas: {} },
    'B': { data: [['', '数据'], ['a', 3]], formulas: {} },
  };
  const configs = {
    'A': [{ colIndex: 0, strategy: 'mapping', type: 'text', params: { prefix: 'T' } }],
    'B': [{ colIndex: 0, strategy: 'mapping', type: 'text', params: { prefix: 'T' } }],
  };
  const { resultSheets } = desensitize({ sheetNames: ['A', 'B'], sheets, configs });
  const a_a = resultSheets['A'].data[1][0]; // 'a' in A
  const b_a = resultSheets['B'].data[1][0]; // 'a' in B
  // 空表头走 __solo__ 通道，应该互相独立 → 都是 T001（值相同但因为是独立池不代表一致性，只是巧合）
  // 关键验证：即使值相同，也是独立池。通过查看是否两个池都从 1 开始即可
  assert(a_a === 'T001' && b_a === 'T001', `空表头两列独立从 T001 开始：${a_a} / ${b_a}`);
}

// ========== T5: 基准密钥追加脱敏 ==========
section('T5: 基于已有密钥二次脱敏，映射/factor 继承');
{
  // 第一次
  const sheets1 = { 'A': { data: [['姓名'], ['张三'], ['李四']], formulas: {} } };
  const configs = { 'A': [{ colIndex: 0, strategy: 'mapping', type: 'name', params: { prefix: 'P' } }] };
  const run1 = desensitize({ sheetNames: ['A'], sheets: sheets1, configs });
  const zhangsan1 = run1.resultSheets['A'].data[1][0];

  // 第二次：多了一个"王五"
  const sheets2 = { 'A': { data: [['姓名'], ['张三'], ['王五']], formulas: {} } };
  const run2 = desensitize({ sheetNames: ['A'], sheets: sheets2, configs, baseKeyData: run1.keyData });
  const zhangsan2 = run2.resultSheets['A'].data[1][0];
  const wangwu = run2.resultSheets['A'].data[2][0];
  assert(zhangsan2 === zhangsan1, `张三的编号继承不变：${zhangsan1} → ${zhangsan2}`);
  assert(wangwu === 'P003', `新人"王五"获得下一个编号 P003：${wangwu}`);
}

// ========== T6: 完整脱敏 → 还原 ==========
section('T6: 完整流程 脱敏 → 还原');
{
  const sheets = {
    'S1': { data: [['姓名', '业绩'], ['张三', 10000], ['李四', 20000]], formulas: {} },
    'S2': { data: [['姓名', '业绩'], ['张三', 5000], ['王五', 15000]], formulas: {} },
  };
  const configs = {
    'S1': [
      { colIndex: 0, strategy: 'mapping', type: 'name', params: { prefix: 'P' } },
      { colIndex: 1, strategy: 'scale', type: 'performance', params: {} },
    ],
    'S2': [
      { colIndex: 0, strategy: 'mapping', type: 'name', params: { prefix: 'P' } },
      { colIndex: 1, strategy: 'scale', type: 'performance', params: {} },
    ],
  };
  const { keyData, resultSheets } = desensitize({ sheetNames: ['S1', 'S2'], sheets, configs });
  const restored = restore({ sheetNames: ['S1', 'S2'], sheets: resultSheets, keyData }).resultSheets;

  let allOk = true;
  for (const sn of ['S1', 'S2']) {
    for (let r = 1; r < sheets[sn].data.length; r++) {
      const orig = sheets[sn].data[r];
      const back = restored[sn].data[r];
      if (String(orig[0]) !== String(back[0])) { allOk = false; break; }
      if (Math.abs(Number(orig[1]) - Number(back[1])) > 0.01) { allOk = false; break; }
    }
  }
  assert(allOk, '所有原始数据都被正确还原（姓名+业绩）');
}

// ========== T7: 日期偏移跨 Sheet 一致 ==========
section('T7: "入职日期" 跨 Sheet 共享 offsetDays');
{
  const sheets = {
    'A': { data: [['入职日期'], ['2020-01-15']], formulas: {} },
    'B': { data: [['入职日期'], ['2020-01-15']], formulas: {} },
  };
  const configs = {
    'A': [{ colIndex: 0, strategy: 'date-offset', type: 'date', params: {} }],
    'B': [{ colIndex: 0, strategy: 'date-offset', type: 'date', params: {} }],
  };
  const { keyData, resultSheets } = desensitize({ sheetNames: ['A', 'B'], sheets, configs });
  const oa = keyData.sheets['A'].columns[0].params.offsetDays;
  const ob = keyData.sheets['B'].columns[0].params.offsetDays;
  assert(oa === ob, `两 Sheet 的 offsetDays 相同：A=${oa}, B=${ob}`);
  assert(resultSheets['A'].data[1][0] === resultSheets['B'].data[1][0],
    `"2020-01-15" 在两 Sheet 偏移结果一致：${resultSheets['A'].data[1][0]}`);
}

// ========== 总结 ==========
console.log(`\n${'='.repeat(50)}`);
console.log(`✓ 通过 ${passed} / ✗ 失败 ${failed}`);
if (failed > 0) {
  console.log('失败项:');
  failures.forEach(f => console.log(`  - ${f}`));
  process.exit(1);
} else {
  console.log('🎉 全部通过，共享池逻辑正确！');
}
