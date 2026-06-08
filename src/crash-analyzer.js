#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

/**
 * Android崩溃日志分析器
 * 从日志文件中提取崩溃堆栈，按异常类型分组统计，输出Top 5崩溃报告
 */

class CrashAnalyzer {
  constructor(logFilePath) {
    this.logFilePath = logFilePath;
    this.crashes = [];
  }

  /**
   * 读取并解析日志文件
   */
  parseLogFile() {
    if (!fs.existsSync(this.logFilePath)) {
      console.error(`错误: 日志文件不存在 - ${this.logFilePath}`);
      process.exit(1);
    }

    const content = fs.readFileSync(this.logFilePath, 'utf-8');
    const lines = content.split('\n');

    let currentCrash = null;
    let inCrashBlock = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // 检测崩溃开始标记
      if (line.includes('E/AndroidRuntime: FATAL EXCEPTION:')) {
        if (currentCrash) {
          // 保存上一个崩溃记录
          this.crashes.push(currentCrash);
        }

        currentCrash = {
          timestamp: this.extractTimestamp(line),
          exceptionType: null,
          exceptionMessage: null,
          stackTrace: [],
          causedBy: []
        };
        inCrashBlock = true;
        continue;
      }

      if (inCrashBlock && currentCrash) {
        // 检测异常类型行（允许前导空格）
        // 匹配格式: [空格] java.lang.XxxException: message 或 [空格] android.XxxException: message
        const exceptionMatch = line.match(/^\s*(java\.[\w\.]+(?:Exception|Error)|android\.[\w\.]+(?:Exception|Error)):\s*(.*)$/);

        if (exceptionMatch) {
          const exceptionType = exceptionMatch[1];
          const exceptionMessage = exceptionMatch[2].trim();

          if (!currentCrash.exceptionType) {
            // 主要异常
            currentCrash.exceptionType = exceptionType;
            currentCrash.exceptionMessage = exceptionMessage;
          } else {
            // Caused by 链中的异常
            currentCrash.causedBy.push({
              type: exceptionType,
              message: exceptionMessage
            });
          }
        }
        // 检测Caused by行
        else if (line.includes('Caused by:')) {
          const causedByMatch = line.match(/Caused by:\s*(java\.[\w\.]+(?:Exception|Error)|android\.[\w\.]+(?:Exception|Error)):\s*(.*)$/);
          if (causedByMatch) {
            const exceptionType = causedByMatch[1];
            const exceptionMessage = causedByMatch[2].trim();
            currentCrash.causedBy.push({
              type: exceptionType,
              message: exceptionMessage
            });
          }
        }
        // 堆栈跟踪行（以at开头或包含 at ）
        else if (line.match(/^\s+at\s+/)) {
          currentCrash.stackTrace.push(line.trim());
        }
        // 空行或新的日志条目表示崩溃块结束
        else if (line.trim() === '' || (line.match(/^\d{4}-\d{2}-\d{2}/) && !line.includes('E/AndroidRuntime:'))) {
          if (currentCrash && currentCrash.exceptionType) {
            this.crashes.push(currentCrash);
          }
          currentCrash = null;
          inCrashBlock = false;

          // 如果是新的日志条目且包含FATAL EXCEPTION，重新处理这一行
          if (line.match(/^\d{4}-\d{2}-\d{2}/) && line.includes('E/AndroidRuntime: FATAL EXCEPTION:')) {
            i--; // 回退一行
          }
        }
      }
    }

    // 添加最后一个崩溃记录
    if (currentCrash && currentCrash.exceptionType) {
      this.crashes.push(currentCrash);
    }
  }

  /**
   * 从日志行中提取时间戳
   */
  extractTimestamp(line) {
    const match = line.match(/^(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\.\d+)/);
    return match ? match[1] : 'Unknown';
  }

  /**
   * 获取根本原因异常类型
   * 如果有Caused by链，返回最后一个Caused by的异常类型
   * 否则返回主要异常类型
   */
  getRootCauseType(crash) {
    if (crash.causedBy && crash.causedBy.length > 0) {
      return crash.causedBy[crash.causedBy.length - 1].type;
    }
    return crash.exceptionType;
  }

  /**
   * 按异常类型分组统计
   */
  groupByExceptionType() {
    const grouped = {};

    this.crashes.forEach(crash => {
      const rootCause = this.getRootCauseType(crash);

      if (!grouped[rootCause]) {
        grouped[rootCause] = {
          type: rootCause,
          count: 0,
          crashes: []
        };
      }

      grouped[rootCause].count++;
      grouped[rootCause].crashes.push(crash);
    });

    return grouped;
  }

  /**
   * 生成崩溃报告
   */
  generateReport() {
    console.log('='.repeat(80));
    console.log('Android 崩溃分析报告');
    console.log('='.repeat(80));
    console.log(`日志文件: ${this.logFilePath}`);
    console.log(`总崩溃数: ${this.crashes.length}`);
    console.log('='.repeat(80));
    console.log();

    const grouped = this.groupByExceptionType();

    // 转换为数组并按次数排序
    const sortedTypes = Object.values(grouped).sort((a, b) => b.count - a.count);

    // 取前5个
    const top5 = sortedTypes.slice(0, 5);

    console.log('【Top 5 崩溃类型】\n');

    top5.forEach((item, index) => {
      console.log(`#${index + 1} ${item.type}`);
      console.log(`   出现次数: ${item.count}`);
      console.log(`   占比: ${((item.count / this.crashes.length) * 100).toFixed(1)}%`);
      console.log();

      // 显示前2个具体崩溃示例
      console.log('   崩溃示例:');
      item.crashes.slice(0, 2).forEach((crash, crashIndex) => {
        console.log(`   [${crashIndex + 1}] 时间: ${crash.timestamp}`);
        console.log(`       异常: ${crash.exceptionType}: ${crash.exceptionMessage}`);

        if (crash.causedBy.length > 0) {
          crash.causedBy.forEach(caused => {
            console.log(`       Caused by: ${caused.type}: ${caused.message}`);
          });
        }

        console.log('       堆栈:');
        crash.stackTrace.slice(0, 5).forEach(stack => {
          console.log(`         ${stack}`);
        });

        if (crash.stackTrace.length > 5) {
          console.log(`         ... (${crash.stackTrace.length - 5} more lines)`);
        }
        console.log();
      });

      console.log('-'.repeat(80));
      console.log();
    });

    // 统计摘要
    console.log('【统计摘要】\n');
    console.log('异常类型分布:');
    sortedTypes.forEach(item => {
      console.log(`  ${item.type}: ${item.count}次 (${((item.count / this.crashes.length) * 100).toFixed(1)}%)`);
    });
    console.log();

    // 时间范围
    if (this.crashes.length > 0) {
      const firstCrash = this.crashes[0];
      const lastCrash = this.crashes[this.crashes.length - 1];
      console.log(`时间范围: ${firstCrash.timestamp} - ${lastCrash.timestamp}`);
    }

    console.log('='.repeat(80));
  }

  /**
   * 导出详细报告到文件
   */
  exportReport(outputPath) {
    const grouped = this.groupByExceptionType();
    const sortedTypes = Object.values(grouped).sort((a, b) => b.count - a.count);

    let report = '';
    report += 'Android 崩溃详细分析报告\n';
    report += '='.repeat(80) + '\n';
    report += `生成时间: ${new Date().toISOString()}\n`;
    report += `日志文件: ${this.logFilePath}\n`;
    report += `总崩溃数: ${this.crashes.length}\n`;
    report += '='.repeat(80) + '\n\n';

    sortedTypes.forEach((item, index) => {
      report += `\n${'#'.repeat(80)}\n`;
      report += `# ${index + 1}. ${item.type}\n`;
      report += `${'#'.repeat(80)}\n`;
      report += `出现次数: ${item.count}\n\n`;

      item.crashes.forEach((crash, crashIndex) => {
        report += `--- 崩溃 #${crashIndex + 1} ---\n`;
        report += `时间: ${crash.timestamp}\n`;
        report += `主要异常: ${crash.exceptionType}: ${crash.exceptionMessage}\n`;

        if (crash.causedBy.length > 0) {
          crash.causedBy.forEach(caused => {
            report += `Caused by: ${caused.type}: ${caused.message}\n`;
          });
        }

        report += '\n完整堆栈:\n';
        crash.stackTrace.forEach(stack => {
          report += `  ${stack}\n`;
        });
        report += '\n';
      });
    });

    fs.writeFileSync(outputPath, report, 'utf-8');
    console.log(`\n详细报告已导出到: ${outputPath}`);
  }
}

// 主程序
function main() {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    console.log('用法: node crash-analyzer.js <日志文件路径> [输出报告路径]');
    console.log('示例: node crash-analyzer.js sample_android.log crash_report.txt');
    process.exit(1);
  }

  const logFilePath = args[0];
  const outputPath = args[1];

  const analyzer = new CrashAnalyzer(logFilePath);

  console.log('正在解析日志文件...');
  analyzer.parseLogFile();

  console.log(`找到 ${analyzer.crashes.length} 个崩溃记录\n`);

  // 生成控制台报告
  analyzer.generateReport();

  // 如果指定了输出路径，导出详细报告
  if (outputPath) {
    analyzer.exportReport(outputPath);
  }
}

if (require.main === module) {
  main();
}

module.exports = CrashAnalyzer;
