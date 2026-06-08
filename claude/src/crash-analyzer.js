#!/usr/bin/env node

/**
 * Android Crash Log Analyzer
 *
 * 从本地 logcat 日志文件中提取 Android 崩溃堆栈，
 * 按异常类型分组统计出现次数，输出排名前5的崩溃报告。
 *
 * 日志格式假设（标准 logcat 格式）：
 *   MM-DD HH:MM:SS.mmm  PID  TID  LEVEL  TAG: message
 *
 * 提取规则：
 *   1. 崩溃块以 "E AndroidRuntime: FATAL EXCEPTION:" 开头
 *   2. 异常行匹配：完整类名 + 可选消息，如
 *      "java.lang.NullPointerException: some message"
 *   3. 支持 Caused by: 链，取根因（最深层 Caused by）作为分组依据
 *   4. 堆栈行以 "\tat " 开头
 *   5. 崩溃块在遇到非 AndroidRuntime 标签行时结束
 *
 * 用法：node crash-analyzer.js [log-file-path]
 *       默认读取同目录下的 sample.log
 */

const fs = require('fs');
const path = require('path');

function parseLogFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split('\n');

  const crashes = [];
  let currentCrash = null;

  for (const line of lines) {
    // 检测 FATAL EXCEPTION 开始新的崩溃块
    if (line.includes('E AndroidRuntime:') && line.includes('FATAL EXCEPTION:')) {
      if (currentCrash) {
        crashes.push(currentCrash);
      }
      const threadMatch = line.match(/FATAL EXCEPTION:\s*(.+)/);
      currentCrash = {
        thread: threadMatch ? threadMatch[1].trim() : 'unknown',
        process: null,
        exceptionType: null,
        exceptionMessage: null,
        rootCauseType: null,
        rootCauseMessage: null,
        stackTrace: [],
        rawLines: [line],
      };
      continue;
    }

    // 在崩溃块内处理后续行
    if (currentCrash) {
      // 非 AndroidRuntime 行表示崩溃块结束
      if (!line.includes('E AndroidRuntime:')) {
        crashes.push(currentCrash);
        currentCrash = null;
        continue;
      }

      currentCrash.rawLines.push(line);

      // 提取 AndroidRuntime: 后面的内容
      const msgMatch = line.match(/E\s+AndroidRuntime:\s*(.*)/);
      if (!msgMatch) continue;
      const msg = msgMatch[1].trim();

      // Process 行
      const processMatch = msg.match(/^Process:\s*(.+),\s*PID:\s*(\d+)/);
      if (processMatch) {
        currentCrash.process = processMatch[1];
        continue;
      }

      // 堆栈行
      if (msg.startsWith('at ') || msg.startsWith('\tat ')) {
        currentCrash.stackTrace.push(msg);
        continue;
      }

      // Caused by 行 — 记录为根因
      const causedByMatch = msg.match(/^Caused by:\s+([\w.$]+)(?::\s*(.*))?/);
      if (causedByMatch) {
        currentCrash.rootCauseType = causedByMatch[1];
        currentCrash.rootCauseMessage = causedByMatch[2] || null;
        continue;
      }

      // 异常行（首次出现的异常类型）
      const exceptionMatch = msg.match(/^([\w.$]+(?:Error|Exception|Throwable))(?::\s*(.*))?/);
      if (exceptionMatch && !currentCrash.exceptionType) {
        currentCrash.exceptionType = exceptionMatch[1];
        currentCrash.exceptionMessage = exceptionMatch[2] || null;
      }
    }
  }

  // 处理文件末尾的最后一个崩溃块
  if (currentCrash) {
    crashes.push(currentCrash);
  }

  return crashes;
}

function analyzeCrashes(crashes) {
  // 按异常类型分组：优先取根因 (Caused by)，否则取主异常
  const groups = {};

  for (const crash of crashes) {
    const type = crash.rootCauseType || crash.exceptionType || 'UnknownException';
    if (!groups[type]) {
      groups[type] = {
        type,
        count: 0,
        samples: [],
      };
    }
    groups[type].count++;
    groups[type].samples.push(crash);
  }

  // 按出现次数降序排序
  const sorted = Object.values(groups).sort((a, b) => b.count - a.count);
  return sorted;
}

function formatReport(ranked, topN = 5) {
  const divider = '='.repeat(70);
  const subDivider = '-'.repeat(70);
  const output = [];

  output.push('');
  output.push(divider);
  output.push(`  Android 崩溃分析报告 — Top ${Math.min(topN, ranked.length)} 崩溃类型`);
  output.push(divider);

  const totalCrashes = ranked.reduce((sum, g) => sum + g.count, 0);
  const totalTypes = ranked.length;
  output.push(`  总崩溃次数: ${totalCrashes}    异常类型数: ${totalTypes}`);
  output.push(divider);

  const top = ranked.slice(0, topN);

  for (let i = 0; i < top.length; i++) {
    const group = top[i];
    const pct = ((group.count / totalCrashes) * 100).toFixed(1);

    output.push('');
    output.push(`  #${i + 1}  ${group.type}`);
    output.push(`      出现次数: ${group.count} (${pct}%)`);

    // 显示该类型下的各个崩溃样本摘要
    output.push(`      崩溃详情:`);

    for (let j = 0; j < group.samples.length; j++) {
      const sample = group.samples[j];
      const msg = sample.rootCauseMessage || sample.exceptionMessage || '(no message)';
      const proc = sample.process || 'unknown';
      const thread = sample.thread;

      output.push(`        [${j + 1}] 进程: ${proc} | 线程: ${thread}`);
      output.push(`            异常: ${sample.rootCauseType || sample.exceptionType}: ${msg}`);

      // 显示前3行堆栈
      const traceLines = sample.stackTrace.slice(0, 3);
      for (const tl of traceLines) {
        output.push(`            ${tl}`);
      }
      if (sample.stackTrace.length > 3) {
        output.push(`            ... (${sample.stackTrace.length - 3} more frames)`);
      }
    }

    output.push(subDivider);
  }

  output.push('');
  return output.join('\n');
}

// --- Main ---
function main() {
  const args = process.argv.slice(2);
  const logFile = args[0] || path.join(__dirname, 'sample.log');

  if (!fs.existsSync(logFile)) {
    console.error(`Error: 日志文件不存在: ${logFile}`);
    console.error(`用法: node crash-analyzer.js [log-file-path]`);
    process.exit(1);
  }

  console.log(`正在分析日志文件: ${logFile}`);

  const crashes = parseLogFile(logFile);
  console.log(`共发现 ${crashes.length} 个崩溃`);

  if (crashes.length === 0) {
    console.log('未检测到 Android 崩溃堆栈。');
    return;
  }

  const ranked = analyzeCrashes(crashes);
  const report = formatReport(ranked, 5);
  console.log(report);
}

main();
