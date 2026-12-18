package com.gennext.gnspider.auth;

import com.gennext.gnspider.employee.Employee;
import com.gennext.gnspider.employee.UserRole;
import java.util.Collection;
import java.util.List;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

/** Authenticated portal account data already loaded during password verification. */
public final class PortalUserDetails implements UserDetails {
    private final Employee employee;
    private final UserRole activeRole;

    public PortalUserDetails(Employee employee) { this(employee, employee.getRole()); }
    public PortalUserDetails(Employee employee, UserRole activeRole) {
        this.employee = employee;
        this.activeRole = activeRole;
    }
    public Employee employee() { return employee; }
    public UserRole activeRole() { return activeRole; }
    @Override public Collection<? extends GrantedAuthority> getAuthorities() {
        return List.of(new SimpleGrantedAuthority("ROLE_" + activeRole.name()));
    }
    @Override public String getPassword() { return employee.getPasswordHash(); }
    @Override public String getUsername() { return employee.getEmployeeId(); }
    @Override public boolean isAccountNonExpired() { return true; }
    @Override public boolean isAccountNonLocked() { return true; }
    @Override public boolean isCredentialsNonExpired() { return true; }
    @Override public boolean isEnabled() { return true; }
}
