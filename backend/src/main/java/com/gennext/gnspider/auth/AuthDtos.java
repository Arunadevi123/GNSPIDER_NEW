
package com.gennext.gnspider.auth;

import com.gennext.gnspider.employee.Employee;
import com.gennext.gnspider.employee.UserRole;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

public final class AuthDtos {

    private AuthDtos() {}

    public record LoginRequest(
            @NotBlank String employeeId,
            @NotBlank @Size(min = 8, max = 72) String password
    ) {}

    public record PasswordResetRequest(
            @NotBlank String email,
            @NotBlank @Size(min = 8, max = 72) String newPassword,
            @NotBlank String confirmPassword
    ) {}

    public record SwitchRoleRequest(@NotNull UserRole role) {}

    public record UserResponse(
            String id,
            String name,
            String email,
            UserRole role,
            List<UserRole> roles
    ) {
        public static UserResponse from(Employee employee, UserRole activeRole, List<UserRole> roles) {
            return new UserResponse(
                    employee.getEmployeeId(),
                    employee.getName(),
                    employee.getEmail(),
                    activeRole,
                    roles
            );
        }
    }

    public record MessageResponse(String message) {}

    public record ApiError(String code, String message) {}
}
