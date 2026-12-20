"""Read-only connectivity checks. Suppress account identifiers and resource names."""
import json
import re
import subprocess

REGION = "ap-southeast-2"


def check(command, region=REGION, query=None):
    args = ["aws", "--profile", "festiveverse", "--region", region,
            "--no-cli-pager", "--no-paginate", "--output", "json"]
    if query:
        args.extend(["--query", query])
    result = subprocess.run(args + command.split(), capture_output=True, text=True)
    error = re.search(r"An error occurred \(([^)]+)\)", result.stderr)
    status = error[1] if error else "failed"
    if result.returncode == 0:
        status = json.loads(result.stdout) if query else "read succeeded"
    print(region, command, status, flush=True)
    return status


if __name__ == "__main__":
    if check("sts get-caller-identity", query="contains(Arn, 'assumed-role/AccountFullAccessRole/')") is not True:
        raise SystemExit("Expected role unavailable. Verify your profile.")
    check("freetier get-account-plan-state", "us-east-1",
          "{plan:accountPlanType,status:accountPlanStatus,credits:accountPlanRemainingCredits}")
    for operation in [
        "cognito-idp list-user-pools --max-results 1", "dynamodb list-tables",
        "lambda list-functions", "apigateway get-rest-apis", "apigatewayv2 get-apis",
        "s3api list-buckets", "amplify list-apps", "cloudwatch describe-alarms",
        "logs describe-log-groups", "ec2 describe-regions", "cloudformation list-stacks",
    ]:
        check(operation)
    check("cloudfront list-distributions", "us-east-1")
