function escapeHtml(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

export interface EmailOptionalSections {
    adminNote?: string;
    remarks?: string[];
}

function buildOptionalEmailSections(options?: EmailOptionalSections): string {
    const sections: string[] = [];

    const note = options?.adminNote?.trim();
    if (note) {
        sections.push(`
            <div style="background-color: #eff6ff; border-left: 4px solid #3b82f6; padding: 16px 20px; border-radius: 6px; margin-top: 24px;">
                <p style="margin: 0 0 6px 0; color: #1e40af; font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em;">
                    Message from Administration
                </p>
                <p style="margin: 0; color: #1f2937; font-size: 14px; line-height: 1.6; white-space: pre-line;">${escapeHtml(note)}</p>
            </div>
        `);
    }

    const remarks = (options?.remarks ?? []).map((r) => r.trim()).filter(Boolean);
    if (remarks.length > 0) {
        const items = remarks
            .map(
                (r) =>
                    `<li style="margin: 0 0 8px 0; color: #374151; font-size: 14px; line-height: 1.5;">&ldquo;${escapeHtml(r)}&rdquo;</li>`
            )
            .join("");
        sections.push(`
            <div style="background-color: #f9fafb; border: 1px solid #e5e7eb; padding: 16px 20px; border-radius: 8px; margin-top: 24px;">
                <p style="margin: 0 0 10px 0; color: #374151; font-size: 14px; font-weight: 700;">
                    Anonymous Peer Feedback
                </p>
                <ul style="margin: 0; padding-left: 18px;">
                    ${items}
                </ul>
            </div>
        `);
    }

    return sections.join("");
}

export const getEvaluatorInvitationEmail = (evaluatorLink: string) => {
    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Evaluator Invitation</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f5f5;">
    <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
        <tr>
            <td align="center">
                <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);">
                    <!-- Header -->
                    <tr>
                        <td style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); padding: 40px 30px; text-align: center;">
                            <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700;">
                                🏆 Dormitory Evaluation System
                            </h1>
                            <p style="margin: 10px 0 0 0; color: #ecfdf5; font-size: 14px;">
                                Evaluator Invitation
                            </p>
                        </td>
                    </tr>
                    
                    <!-- Content -->
                    <tr>
                        <td style="padding: 40px 30px;">
                            <h2 style="margin: 0 0 20px 0; color: #1f2937; font-size: 24px; font-weight: 600;">
                                You've Been Selected as an Evaluator! 🎉
                            </h2>
                            
                            <p style="margin: 0 0 20px 0; color: #4b5563; font-size: 16px; line-height: 1.6;">
                                Congratulations! You have been selected to participate as an evaluator in the dormitory evaluation process. Your input is valuable in helping us maintain and improve our dormitory standards.
                            </p>
                            
                            <div style="background-color: #f0fdf4; border-left: 4px solid #10b981; padding: 20px; margin: 20px 0; border-radius: 4px;">
                                <p style="margin: 0; color: #374151; font-size: 14px; line-height: 1.6;">
                                    <strong>What's Next?</strong><br>
                                    Click the button below to access your evaluator dashboard and begin the evaluation process. You'll be able to review and rate your fellow dormers based on established criteria.
                                </p>
                            </div>
                            
                            <!-- CTA Button -->
                            <table width="100%" cellpadding="0" cellspacing="0" style="margin: 30px 0;">
                                <tr>
                                    <td align="center">
                                        <a href="${evaluatorLink}" style="display: inline-block; background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: #ffffff; text-decoration: none; padding: 16px 40px; border-radius: 8px; font-size: 16px; font-weight: 600; box-shadow: 0 4px 6px rgba(16, 185, 129, 0.4);">
                                            Access Evaluator Dashboard →
                                        </a>
                                    </td>
                                </tr>
                            </table>
                            
                            <p style="margin: 20px 0 0 0; color: #6b7280; font-size: 14px; line-height: 1.6;">
                                If the button doesn't work, copy and paste this link into your browser:
                            </p>
                            <p style="margin: 10px 0 0 0;">
                                <a href="${evaluatorLink}" style="color: #10b981; text-decoration: none; word-break: break-all; font-size: 14px;">
                                    ${evaluatorLink}
                                </a>
                            </p>
                        </td>
                    </tr>
                    
                    <!-- Footer -->
                    <tr>
                        <td style="background-color: #f9fafb; padding: 30px; text-align: center; border-top: 1px solid #e5e7eb;">
                            <p style="margin: 0 0 10px 0; color: #6b7280; font-size: 14px;">
                                Thank you for your participation!
                            </p>
                            <p style="margin: 0; color: #9ca3af; font-size: 12px;">
                                © ${new Date().getFullYear()} Dormitory Evaluation System. All rights reserved.
                            </p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>
    `.trim();
};

export const getResultsEmail = (dormerName: string, criteriaResults: { name: string, score: number, weight: number, description: string }[], totalScore: number, rank: number, schoolYear: string, semester: string, options?: EmailOptionalSections) => {
    const safeDormerName = escapeHtml(dormerName);
    const safeSchoolYear = escapeHtml(schoolYear);
    const optionalHtml = buildOptionalEmailSections(options);
    const criteriaRows = criteriaResults.map(result => `
        <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 12px 0;">
                <p style="margin: 0; color: #1f2937; font-weight: 600;">${escapeHtml(result.name)}</p>
                <p style="margin: 4px 0 0 0; color: #6b7280; font-size: 12px;">${escapeHtml(result.description)}</p>
            </td>
            <td style="padding: 12px 0; text-align: center; color: #4b5563;">
                <span style="background-color: #e5e7eb; padding: 2px 8px; border-radius: 12px; font-size: 12px; font-weight: 500;">
                    ${result.weight}%
                </span>
            </td>
            <td style="padding: 12px 0; text-align: right; font-weight: 600; color: #1f2937;">
                ${result.score.toFixed(2)}
            </td>
        </tr>
    `).join('');

    const formattedSemester = semester === "1" ? "1st" :
        semester === "2" ? "2nd" : semester;
    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Evaluation Results</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f5f5;">
    <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
        <tr>
            <td align="center">
                <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);">
                    <!-- Header -->
                    <tr>
                        <td style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); padding: 40px 30px; text-align: center;">
                            <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700;">
                                📊 Evaluation Results
                            </h1>
                            <p style="margin: 10px 0 0 0; color: #ecfdf5; font-size: 16px;">
                                S.Y. ${safeSchoolYear} ${formattedSemester} Semester
                            </p>
                        </td>
                    </tr>
                    
                    <!-- Content -->
                    <tr>
                        <td style="padding: 40px 30px;">
                            <h2 style="margin: 0 0 10px 0; color: #1f2937; font-size: 24px; font-weight: 600;">
                                Congratulations, ${safeDormerName}
                            </h2>
                            <p style="margin: 0 0 30px 0; color: #6b7280; font-size: 16px;">
                                Your evaluation results have been finalized. Here is a breakdown of your performance based on the specific criteria.
                            </p>
                            
                            <!-- Total Score Card -->
                            <div style="display: flex; gap: 20px; margin-bottom: 30px;">
                                <div style="flex: 1; background-color: #f0fdf4; border: 1px solid #bbf7d0; padding: 20px; border-radius: 8px; text-align: center;">
                                    <p style="margin: 0; color: #166534; font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600;">
                                        Final Score
                                    </p>
                                    <p style="margin: 10px 0 0 0; color: #15803d; font-size: 36px; font-weight: 800;">
                                        ${totalScore.toFixed(2)}
                                    </p>
                                </div>
                                <div style="flex: 1; background-color: #f0fdf4; border: 1px solid #bbf7d0; padding: 20px; border-radius: 8px; text-align: center;">
                                    <p style="margin: 0; color: #166534; font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600;">
                                        Rank
                                    </p>
                                    <p style="margin: 10px 0 0 0; color: #15803d; font-size: 36px; font-weight: 800;">
                                        #${rank}
                                    </p>
                                </div>
                            </div>

                            <!-- Criteria Breakdown -->
                            <h3 style="margin: 0 0 15px 0; color: #374151; font-size: 18px; font-weight: 600; border-left: 4px solid #10b981; padding-left: 10px;">
                                Detailed Breakdown
                            </h3>
                            
                            <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 20px;">
                                <thead>
                                    <tr>
                                        <th style="text-align: left; padding-bottom: 10px; color: #6b7280; font-size: 12px; text-transform: uppercase;">Criteria</th>
                                        <th style="padding-bottom: 10px; text-align: center; color: #6b7280; font-size: 12px; text-transform: uppercase;">Weight</th>
                                        <th style="text-align: right; padding-bottom: 10px; color: #6b7280; font-size: 12px; text-transform: uppercase;">Points</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${criteriaRows}
                                </tbody>
                            </table>

                            ${optionalHtml}

                            <div style="background-color: #f9fafb; padding: 20px; border-radius: 8px; margin-top: 30px; font-size: 14px; color: #6b7280; line-height: 1.6;">
                                <p style="margin: 0;">
                                    <strong>Note:</strong> These results are aggregated from objective metrics and peer evaluations. If you have any questions regarding your score, please contact the administration.
                                </p>
                            </div>
                        </td>
                    </tr>
                    
                    <!-- Footer -->
                    <tr>
                        <td style="background-color: #f9fafb; padding: 30px; text-align: center; border-top: 1px solid #e5e7eb;">
                            <p style="margin: 0 0 10px 0; color: #6b7280; font-size: 14px;">
                                Dormitory Evaluation System
                            </p>
                            <p style="margin: 0; color: #9ca3af; font-size: 12px;">
                                © ${new Date().getFullYear()} All rights reserved.
                            </p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>
    `.trim();
};

export const getEvictedResultsEmail = (dormerName: string, criteriaResults: { name: string, score: number, weight: number, description: string }[], totalScore: number, rank: number, schoolYear: string, semester: string, options?: EmailOptionalSections) => {
    const safeDormerName = escapeHtml(dormerName);
    const safeSchoolYear = escapeHtml(schoolYear);
    const optionalHtml = buildOptionalEmailSections(options);
    const criteriaRows = criteriaResults.map(result => `
        <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 12px 0;">
                <p style="margin: 0; color: #1f2937; font-weight: 600;">${escapeHtml(result.name)}</p>
                <p style="margin: 4px 0 0 0; color: #6b7280; font-size: 12px;">${escapeHtml(result.description)}</p>
            </td>
            <td style="padding: 12px 0; text-align: center; color: #4b5563;">
                <span style="background-color: #e5e7eb; padding: 2px 8px; border-radius: 12px; font-size: 12px; font-weight: 500;">
                    ${result.weight}%
                </span>
            </td>
            <td style="padding: 12px 0; text-align: right; font-weight: 600; color: #1f2937;">
                ${result.score.toFixed(2)}
            </td>
        </tr>
    `).join('');

    const formattedSemester = semester === "1" ? "1st" :
        semester === "2" ? "2nd" : semester;
    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Evaluation Results</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f5f5;">
    <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
        <tr>
            <td align="center">
                <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);">
                    <!-- Header -->
                    <tr>
                        <td style="background: linear-gradient(135deg, #ef4444 0%, #b91c1c 100%); padding: 40px 30px; text-align: center;">
                            <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700;">
                                📝 Evaluation Results
                            </h1>
                            <p style="margin: 10px 0 0 0; color: #fecaca; font-size: 16px;">
                                S.Y. ${safeSchoolYear} ${formattedSemester} Semester
                            </p>
                        </td>
                    </tr>
                    
                    <!-- Content -->
                    <tr>
                        <td style="padding: 40px 30px;">
                            <h2 style="margin: 0 0 10px 0; color: #1f2937; font-size: 24px; font-weight: 600;">
                                Thank you, ${safeDormerName}
                            </h2>
                            
                            <div style="color: #4b5563; font-size: 16px; line-height: 1.6; margin-bottom: 30px;">
                                <p style="margin-bottom: 16px;">
                                    I am writing this email with a heavy heart, as this is one of the most difficult messages I have had to craft.
                                </p>
                                <p style="margin-bottom: 16px;">
                                    After the evaluation process and long deliberation with SAs and adviser, we have finalized the rank of the dormers from the past semester. It was a difficult process, and it pains me to inform you that you are among the residents who will not be retained for the next semester.
                                </p>
                                <p style="margin-bottom: 16px;">
                                    Please know that this decision was not made lightly and not an easy one. While your time in Mabolo may have been short, I genuinely hope it was meaningful. I believe that setbacks are often setups for a comeback. We all have areas where we can grow, and this transition does not define your worth or your potential as an individual.
                                </p>
                                <p style="margin-bottom: 16px;">
                                    I personally care for you and value the time you spent with us. I hope you take this not as a closed door, but as an opportunity to start fresh and be better. I am rooting for your success in your next chapter.
                                </p>
                                <p style="margin-bottom: 0;">
                                    See you on campus guys!
                                </p>
                            </div>
                            
                            <!-- Total Score Card -->
                            <div style="display: flex; gap: 20px; margin-bottom: 30px;">
                                <div style="flex: 1; background-color: #fef2f2; border: 1px solid #fecaca; padding: 20px; border-radius: 8px; text-align: center;">
                                    <p style="margin: 0; color: #991b1b; font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600;">
                                        Final Score
                                    </p>
                                    <p style="margin: 10px 0 0 0; color: #dc2626; font-size: 36px; font-weight: 800;">
                                        ${totalScore.toFixed(2)}
                                    </p>
                                </div>
                                <div style="flex: 1; background-color: #fef2f2; border: 1px solid #fecaca; padding: 20px; border-radius: 8px; text-align: center;">
                                    <p style="margin: 0; color: #991b1b; font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600;">
                                        Rank
                                    </p>
                                    <p style="margin: 10px 0 0 0; color: #dc2626; font-size: 36px; font-weight: 800;">
                                        #${rank}
                                    </p>
                                </div>
                            </div>

                            <!-- Criteria Breakdown -->
                            <h3 style="margin: 0 0 15px 0; color: #374151; font-size: 18px; font-weight: 600; border-left: 4px solid #ef4444; padding-left: 10px;">
                                Detailed Breakdown
                            </h3>
                            
                            <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 20px;">
                                <thead>
                                    <tr>
                                        <th style="text-align: left; padding-bottom: 10px; color: #6b7280; font-size: 12px; text-transform: uppercase;">Criteria</th>
                                        <th style="padding-bottom: 10px; text-align: center; color: #6b7280; font-size: 12px; text-transform: uppercase;">Weight</th>
                                        <th style="text-align: right; padding-bottom: 10px; color: #6b7280; font-size: 12px; text-transform: uppercase;">Points</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${criteriaRows}
                                </tbody>
                            </table>

                            ${optionalHtml}

                            <div style="background-color: #f9fafb; padding: 20px; border-radius: 8px; margin-top: 30px; font-size: 14px; color: #6b7280; line-height: 1.6;">
                                <p style="margin: 0;">
                                    <strong>Note:</strong> These results are aggregated from objective metrics and peer evaluations. If you have any questions regarding your score, please contact the administration.
                                </p>
                            </div>
                        </td>
                    </tr>
                    
                    <!-- Footer -->
                    <tr>
                        <td style="background-color: #f9fafb; padding: 30px; text-align: center; border-top: 1px solid #e5e7eb;">
                            <p style="margin: 0 0 10px 0; color: #6b7280; font-size: 14px;">
                                Dormitory Evaluation System
                            </p>
                            <p style="margin: 0; color: #9ca3af; font-size: 12px;">
                                © ${new Date().getFullYear()} All rights reserved.
                            </p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>
    `.trim();
};


export const getAnnualResultsEmail = (
    dormerName: string,
    sem1Score: number | null,
    sem2Score: number | null,
    combinedScore: number,
    rank: number,
    schoolYear: string,
    isEvicted: boolean
) => {
    const headerGradient = isEvicted
        ? "linear-gradient(135deg, #ef4444 0%, #b91c1c 100%)"
        : "linear-gradient(135deg, #10b981 0%, #059669 100%)";
    const statusText = isEvicted
        ? "Based on the combined school year evaluation results, you have been placed on the eviction list for the next academic year. Please coordinate with the dormitory administration for next steps."
        : "Congratulations! Based on the combined school year evaluation results, you have retained your dormitory slot for the next academic year.";

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Annual Evaluation Results</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f5f5;">
    <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
        <tr>
            <td align="center">
                <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);">
                    <tr>
                        <td style="background: ${headerGradient}; padding: 36px 30px; text-align: center;">
                            <h1 style="margin: 0; color: #ffffff; font-size: 26px; font-weight: 700;">
                                Dormitory Evaluation System
                            </h1>
                            <p style="margin: 8px 0 0 0; color: #f9fafb; font-size: 14px;">
                                Full School Year Combined Results — AY ${schoolYear}
                            </p>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding: 36px 30px;">
                            <h2 style="margin: 0 0 16px 0; color: #1f2937; font-size: 20px;">
                                Hello ${dormerName},
                            </h2>
                            <p style="margin: 0 0 24px 0; color: #4b5563; font-size: 15px; line-height: 1.6;">
                                ${statusText}
                            </p>
                            <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse: collapse; margin-bottom: 24px;">
                                <tr style="border-bottom: 1px solid #e5e7eb;">
                                    <td style="padding: 12px 0; color: #4b5563;">1st Semester Score</td>
                                    <td style="padding: 12px 0; text-align: right; font-weight: 600; color: #1f2937;">
                                        ${sem1Score !== null ? sem1Score.toFixed(2) : "N/A"}
                                    </td>
                                </tr>
                                <tr style="border-bottom: 1px solid #e5e7eb;">
                                    <td style="padding: 12px 0; color: #4b5563;">2nd Semester Score</td>
                                    <td style="padding: 12px 0; text-align: right; font-weight: 600; color: #1f2937;">
                                        ${sem2Score !== null ? sem2Score.toFixed(2) : "N/A"}
                                    </td>
                                </tr>
                                <tr style="border-bottom: 2px solid #e5e7eb;">
                                    <td style="padding: 14px 0; font-weight: 700; color: #1f2937;">Combined Final Score</td>
                                    <td style="padding: 14px 0; text-align: right; font-weight: 700; font-size: 18px; color: ${isEvicted ? "#dc2626" : "#059669"};">
                                        ${combinedScore.toFixed(2)}
                                    </td>
                                </tr>
                                <tr>
                                    <td style="padding: 12px 0; color: #4b5563;">Final Annual Rank</td>
                                    <td style="padding: 12px 0; text-align: right; font-weight: 700; color: #1f2937;">
                                        #${rank}
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>
                    <tr>
                        <td style="background-color: #f9fafb; padding: 24px; text-align: center; border-top: 1px solid #e5e7eb;">
                            <p style="margin: 0; color: #9ca3af; font-size: 12px;">
                                © ${new Date().getFullYear()} Dormitory Evaluation System. All rights reserved.
                            </p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>
    `.trim();
};
